<template>
  <div class="acc-settings">
    <div class="acc-settings__title">
      <el-icon><Connection /></el-icon>
      GitHub 公共加速
      <span class="sub">通过公共镜像加速 GitHub 请求与下载（不做本机 HTTP/SOCKS 代理）</span>
    </div>

    <div class="acc-row">
      <div class="acc-row__label">
        <span>启用公共加速</span>
        <span class="desc">
          开启后所有 GitHub API、下载、文件预览、Action 日志、HTTPS Clone 等请求都会改写为「镜像前缀 + 原始链接」；
          SSH 地址无法经由 HTTP 镜像加速，会保留原地址并额外显示 HTTPS 加速克隆地址。
        </span>
      </div>
      <el-switch :model-value="form.enabled" @change="onToggleEnabled" />
    </div>

    <div class="acc-row">
      <div class="acc-row__label">
        <span>加速线路</span>
        <span class="desc">可从内置公共线路或自定义镜像中选择一个使用；公共镜像可能随时失效，建议先点击「测试线路」</span>
      </div>
      <div class="acc-row__control">
        <el-select v-model="form.presetId" style="width: 280px">
          <el-option-group label="内置公共线路">
            <el-option v-for="m in store.mirrors" :key="m.id" :label="m.name" :value="m.id" />
          </el-option-group>
          <el-option-group v-if="form.customMirrors.length" label="自定义镜像">
            <el-option
              v-for="m in form.customMirrors"
              :key="m.id"
              :label="`${m.name}（${mirrorHost(m.prefix)}）`"
              :value="customMirrorKey(m.id)"
            />
          </el-option-group>
        </el-select>
      </div>
    </div>

    <div v-if="selectedDescription" class="acc-tip">{{ selectedDescription }}</div>

    <div class="acc-custom">
      <div class="acc-custom__head">
        <div class="acc-custom__title">
          自定义镜像
          <span class="sub">可添加多个自定义名称与前缀，并选择其中一个使用</span>
        </div>
        <el-button
          size="small"
          type="primary"
          plain
          :loading="discovering"
          :disabled="testingAll"
          @click="onDiscover"
        >
          {{ discovering ? `查找中 ${discoverProgress.done}/${discoverProgress.total}` : '查找可用代理' }}
        </el-button>
      </div>

      <div v-if="form.customMirrors.length" class="acc-custom__list">
        <div
          v-for="m in form.customMirrors"
          :key="m.id"
          class="acc-custom__item"
          :class="{ 'is-active': form.presetId === customMirrorKey(m.id) }"
        >
          <div class="acc-custom__info">
            <div class="acc-custom__name">
              {{ m.name }}
              <span v-if="form.presetId === customMirrorKey(m.id)" class="acc-custom__tag">使用中</span>
            </div>
            <code class="acc-custom__prefix">{{ m.prefix }}</code>
          </div>
          <div class="acc-custom__ops">
            <el-button
              size="small"
              :type="form.presetId === customMirrorKey(m.id) ? 'success' : 'primary'"
              plain
              :disabled="form.presetId === customMirrorKey(m.id)"
              @click="selectCustom(m)"
            >使用</el-button>
            <el-button size="small" @click="editCustom(m)">编辑</el-button>
            <el-button size="small" type="danger" plain @click="removeCustom(m)">删除</el-button>
          </div>
        </div>
      </div>
      <div v-else class="acc-custom__empty">暂无自定义镜像，可在下方添加</div>

      <div class="acc-custom__form">
        <el-input v-model="customForm.name" placeholder="名称，例如：我的加速线路" style="width: 210px" />
        <el-input v-model="customForm.prefix" placeholder="https://your-mirror.example/" style="flex: 1; min-width: 230px" />
        <el-button :loading="testingDraft" :disabled="!canTestDraft" @click="onTestDraft">测试</el-button>
        <el-button type="primary" :disabled="!canSubmitCustom" @click="submitCustom">
          {{ editingCustomId ? '保存修改' : '添加镜像' }}
        </el-button>
        <el-button v-if="editingCustomId" @click="cancelCustomEdit">取消</el-button>
      </div>
      <div v-if="draftTestResult" class="acc-draft-result" :class="{ 'is-ok': draftTestResult.ok }">
        <el-tag size="small" :type="resultTagType(draftTestResult)" effect="plain">{{ resultLabel(draftTestResult) }}</el-tag>
        <span class="acc-draft-result__text">{{ draftTestResult.summary }}</span>
      </div>
      <div class="acc-tip">自定义名称仅用于本机显示；前缀必须为 https:// 开头。可先点击「测试」确认可用后再添加到列表；添加后可点击「使用」切换，最后点击下方「保存并应用」生效。</div>

      <div v-if="discoverResults.length" class="acc-discover">
        <div class="acc-discover__head">
          <span class="acc-discover__title">公共代理查找结果</span>
          <span class="acc-discover__summary">{{ discoverSummary || '正在逐个测试候选代理…' }}</span>
        </div>
        <div class="acc-discover__list">
          <div v-for="r in discoverResults" :key="r.prefix" class="acc-discover__item">
            <div class="acc-discover__info">
              <div class="acc-discover__name">
                {{ r.name }}
                <span v-if="isPrefixInList(r.prefix)" class="acc-custom__tag">已添加</span>
              </div>
              <code class="acc-custom__prefix">{{ r.prefix }}</code>
              <div v-if="discoverDetail(r)" class="acc-status__detail" :title="discoverDetail(r)">{{ discoverDetail(r) }}</div>
            </div>
            <div class="acc-status__ops">
              <el-tag size="small" :type="discoverTag(r)" effect="plain">{{ discoverLabel(r) }}</el-tag>
              <el-button
                v-if="!isPrefixInList(r.prefix) && r.status === 'done'"
                size="small"
                plain
                @click="addDiscovered(r)"
              >添加</el-button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="acc-status">
      <div class="acc-status__head">
        <div class="acc-custom__title">
          线路状态
          <span class="sub">对列表内全部内置 / 自定义镜像一键测试并显示可用状态</span>
        </div>
        <el-button size="small" type="primary" plain :loading="testingAll" :disabled="discovering" @click="onTestAll">
          {{ testingAll ? `测试中 ${testedCount}/${allEntries.length}` : '一键测试全部' }}
        </el-button>
      </div>
      <div class="acc-status__list">
        <div
          v-for="entry in allEntries"
          :key="entry.key"
          class="acc-status__item"
          :class="{ 'is-active': form.presetId === entry.key }"
        >
          <div class="acc-status__info">
            <div class="acc-status__name">
              {{ entry.name }}
              <span v-if="entry.custom" class="acc-custom__tag">自定义</span>
              <span v-if="form.presetId === entry.key" class="acc-custom__tag">使用中</span>
            </div>
            <code class="acc-custom__prefix">{{ entry.prefix || '前缀无效' }}</code>
            <div v-if="statusDetail(entry.key)" class="acc-status__detail" :title="statusDetail(entry.key)">
              {{ statusDetail(entry.key) }}
            </div>
          </div>
          <div class="acc-status__ops">
            <el-tag size="small" :type="statusTag(entry.key)" effect="plain">{{ statusLabel(entry.key) }}</el-tag>
            <el-button size="small" :loading="isTesting(entry.key)" :disabled="testingAll || discovering" @click="testEntry(entry)">测试</el-button>
            <el-button
              size="small"
              type="primary"
              plain
              :disabled="form.presetId === entry.key"
              @click="form.presetId = entry.key"
            >使用</el-button>
          </div>
        </div>
      </div>
    </div>

    <div class="acc-row">
      <div class="acc-row__label">
        <span>镜像失败自动回退直连</span>
        <span class="desc">镜像不可用或返回异常时自动改用 GitHub 原始地址，并弹出「已回退直连」提示</span>
      </div>
      <el-switch v-model="form.fallbackDirect" :disabled="!form.enabled" />
    </div>

    <el-alert
      v-if="form.enabled"
      type="warning"
      :closable="false"
      show-icon
      class="acc-alert"
      title="高风险提示：开启后 PAT 与私有仓库请求也会经过所选第三方公共镜像"
      description="公共镜像运营方可能看到 Authorization、私有仓库内容与文件内容；公共镜像通常只读，Push/Pull 无法依赖镜像完成。请仅在信任该镜像或仅操作公开仓库时使用。"
    />

    <div class="acc-preview">
      <div class="acc-preview__label">当前选择前缀</div>
      <code>{{ selectedPrefix || '未配置有效镜像前缀' }}</code>
    </div>

    <div v-if="testResult" class="acc-test-result" :class="{ 'is-ok': testResult.ok }">
      <div class="acc-test-result__title">{{ testResult.ok ? '线路测试通过' : '线路测试未完全通过' }}</div>
      <div>API：{{ testResult.apiOk ? `可用（${testResult.apiMs}ms）` : `不可用（${testResult.apiError}）` }}</div>
      <div>公开文件下载：{{ testResult.downloadOk ? `可用（${testResult.downloadMs}ms）` : `不可用（${testResult.downloadError}）` }}</div>
      <div class="acc-test-result__hint">测试请求不携带任何 Token；Web/Android WebView 环境如提示跨域失败，通常是镜像未返回 CORS 头。</div>
    </div>

    <div class="acc-actions">
      <el-button :loading="testing" @click="onTest">测试线路</el-button>
      <el-button type="primary" :loading="saving" @click="onSave">保存并应用</el-button>
      <el-button @click="onReset">恢复默认</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Connection } from '@element-plus/icons-vue'
import { useAcceleratorStore } from '@/stores/useAcceleratorStore'
import { useLogStore } from '@/stores/useLogStore'
import {
  PUBLIC_MIRROR_DISCOVERY_CANDIDATES,
  type GitHubMirrorCandidate
} from '@/config/githubMirrors'
import {
  DEFAULT_ACCELERATOR_CONFIG,
  CUSTOM_MIRROR_PREFIX,
  customMirrorKey,
  getMirrorPresetById,
  normalizeMirrorPrefix,
  testMirror,
  type AcceleratorConfig,
  type CustomMirror,
  type MirrorTestResult
} from '@/utils/githubAccelerator'

defineOptions({ name: 'AcceleratorSettings' })

const store = useAcceleratorStore()
const logStore = useLogStore()

function cloneConfig(cfg: AcceleratorConfig): AcceleratorConfig {
  return { ...cfg, customMirrors: (cfg.customMirrors || []).map(m => ({ ...m })) }
}

const form = reactive<AcceleratorConfig>(cloneConfig(store.config))
const customForm = reactive({ name: '', prefix: '' })
const editingCustomId = ref('')
const testing = ref(false)
const testingAll = ref(false)
const testedCount = ref(0)
const testingDraft = ref(false)
const saving = ref(false)
const testResult = ref<MirrorTestResult | null>(null)
const draftTestResult = ref<MirrorTestResult | null>(null)
const testResults = reactive<Record<string, MirrorTestResult>>({})
const testingKeys = ref<string[]>([])
const discovering = ref(false)
const discoverProgress = reactive({ done: 0, total: 0 })
const discoverSummary = ref('')
const discoverResults = ref<DiscoveryResult[]>([])

interface DiscoveryResult {
  key: string
  name: string
  prefix: string
  status: 'pending' | 'testing' | 'done'
  result?: MirrorTestResult
}

type TagType = 'success' | 'warning' | 'danger' | 'info'

interface MirrorEntry {
  key: string
  name: string
  prefix: string
  custom?: boolean
}

const allEntries = computed<MirrorEntry[]>(() => [
  ...store.mirrors.map(m => ({
    key: m.id,
    name: m.name,
    prefix: normalizeMirrorPrefix(m.prefix)
  })),
  ...form.customMirrors.map(m => ({
    key: customMirrorKey(m.id),
    name: m.name,
    prefix: normalizeMirrorPrefix(m.prefix),
    custom: true
  }))
])

const selectedCustom = computed<CustomMirror | undefined>(() => {
  if (!form.presetId.startsWith(CUSTOM_MIRROR_PREFIX)) return undefined
  const id = form.presetId.slice(CUSTOM_MIRROR_PREFIX.length)
  return form.customMirrors.find(m => m.id === id)
})

const selectedPrefix = computed(() => {
  if (selectedCustom.value) return normalizeMirrorPrefix(selectedCustom.value.prefix)
  if (form.presetId.startsWith(CUSTOM_MIRROR_PREFIX)) return ''
  const preset = getMirrorPresetById(form.presetId)
  return preset ? normalizeMirrorPrefix(preset.prefix) : ''
})

const selectedDescription = computed(() => {
  if (selectedCustom.value) {
    return `自定义镜像「${selectedCustom.value.name}」；公共镜像为第三方服务，请确认可信并支持所需接口。`
  }
  if (form.presetId.startsWith(CUSTOM_MIRROR_PREFIX)) return ''
  return getMirrorPresetById(form.presetId)?.description || ''
})

const canSubmitCustom = computed(
  () => !!customForm.name.trim() && !!normalizeMirrorPrefix(customForm.prefix)
)
const canTestDraft = computed(() => !!normalizeMirrorPrefix(customForm.prefix))

function resultTagType(r: MirrorTestResult): TagType {
  if (r.ok) return 'success'
  if (r.apiOk || r.downloadOk) return 'warning'
  return 'danger'
}

function resultLabel(r: MirrorTestResult): string {
  if (r.ok) return '可用'
  if (r.apiOk || r.downloadOk) return '部分可用'
  return '不可用'
}

function resultMeta(r: MirrorTestResult | undefined, testingNow: boolean): { label: string; type: TagType; detail: string } {
  if (testingNow) return { label: '测试中', type: 'info', detail: '正在测试…' }
  if (!r) return { label: '未测试', type: 'info', detail: '' }
  if (r.ok) {
    return {
      label: '可用',
      type: 'success',
      detail: `API ${r.apiMs}ms · 下载 ${r.downloadMs}ms`
    }
  }
  if (r.apiOk || r.downloadOk) {
    return { label: '部分可用', type: 'warning', detail: r.summary }
  }
  return { label: '不可用', type: 'danger', detail: r.error || r.summary || '不可用' }
}

function isTesting(key: string): boolean {
  return testingKeys.value.includes(key)
}

function setTesting(key: string, active: boolean) {
  if (active) {
    if (!testingKeys.value.includes(key)) testingKeys.value = [...testingKeys.value, key]
  } else {
    testingKeys.value = testingKeys.value.filter(k => k !== key)
  }
}

function statusLabel(key: string): string {
  return resultMeta(testResults[key], isTesting(key)).label
}

function statusTag(key: string): TagType {
  return resultMeta(testResults[key], isTesting(key)).type
}

function statusDetail(key: string): string {
  return resultMeta(testResults[key], isTesting(key)).detail
}

function isPrefixInList(prefix: string): boolean {
  const normalized = normalizeMirrorPrefix(prefix)
  if (!normalized) return false
  if (form.customMirrors.some(m => normalizeMirrorPrefix(m.prefix) === normalized)) return true
  if (store.mirrors.some(m => normalizeMirrorPrefix(m.prefix) === normalized)) return true
  return false
}

function appendCustomMirror(name: string, prefix: string, result?: MirrorTestResult): string {
  const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  form.customMirrors.push({ id, name, prefix })
  if (result) testResults[customMirrorKey(id)] = result
  return id
}

function discoverLabel(r: DiscoveryResult): string {
  if (r.status === 'pending') return '等待测试'
  if (r.status === 'testing') return '测试中'
  if (!r.result) return '不可用'
  return resultLabel(r.result)
}

function discoverTag(r: DiscoveryResult): TagType {
  if (r.status !== 'done' || !r.result) return 'info'
  return resultTagType(r.result)
}

function discoverDetail(r: DiscoveryResult): string {
  if (r.status === 'pending') return ''
  if (r.status === 'testing') return '正在测试…'
  if (!r.result) return '测试失败'
  if (r.result.ok) return `API ${r.result.apiMs}ms · 下载 ${r.result.downloadMs}ms`
  return r.result.summary || r.result.error || '不可用'
}

function addDiscovered(r: DiscoveryResult) {
  const prefix = normalizeMirrorPrefix(r.prefix)
  if (!prefix) {
    ElMessage.error('镜像前缀无效')
    return
  }
  if (isPrefixInList(prefix)) {
    ElMessage.info('该代理已在列表中存在')
    return
  }
  appendCustomMirror(r.name, prefix, r.result)
  ElMessage.success(`已添加自定义镜像「${r.name}」`)
}

function discoverRank(r: DiscoveryResult): number {
  if (r.status !== 'done' || !r.result) return 1
  if (r.result.ok) return 4
  if (r.result.apiOk || r.result.downloadOk) return 3
  return 2
}

async function onDiscover() {
  if (discovering.value) return
  const known = new Set<string>()
  for (const m of store.mirrors) {
    const p = normalizeMirrorPrefix(m.prefix)
    if (p) known.add(p)
  }
  for (const m of form.customMirrors) {
    const p = normalizeMirrorPrefix(m.prefix)
    if (p) known.add(p)
  }
  const seen = new Set<string>()
  const candidates: GitHubMirrorCandidate[] = []
  for (const c of PUBLIC_MIRROR_DISCOVERY_CANDIDATES) {
    const prefix = normalizeMirrorPrefix(c.prefix)
    if (!prefix || known.has(prefix) || seen.has(prefix)) continue
    seen.add(prefix)
    candidates.push({ name: c.name, prefix })
  }
  if (!candidates.length) {
    discoverResults.value = []
    discoverSummary.value = ''
    ElMessage.info('候选池中的公共代理均已在内置或自定义列表中')
    return
  }

  discoverResults.value = candidates.map(c => ({
    key: c.prefix,
    name: c.name,
    prefix: c.prefix,
    status: 'pending'
  }))
  discoverProgress.done = 0
  discoverProgress.total = candidates.length
  discoverSummary.value = '正在逐个测试候选代理（不带 Token）…'
  discovering.value = true

  let autoAdded = 0
  try {
    const queue = candidates.map((c, idx) => ({ candidate: c, index: idx }))
    const worker = async () => {
      while (queue.length) {
        const item = queue.shift()
        if (!item) break
        const { candidate, index } = item
        discoverResults.value[index] = {
          ...discoverResults.value[index],
          status: 'testing'
        }
        let result: MirrorTestResult
        try {
          result = await testMirror(candidate.prefix, 6000)
        } catch (e: any) {
          result = {
            ok: false,
            apiOk: false,
            downloadOk: false,
            apiMs: 0,
            downloadMs: 0,
            apiError: String(e?.message || e || '测试失败'),
            downloadError: String(e?.message || e || '测试失败'),
            error: String(e?.message || e || '测试失败'),
            summary: String(e?.message || e || '测试失败')
          }
        }
        discoverResults.value[index] = {
          key: candidate.prefix,
          name: candidate.name,
          prefix: candidate.prefix,
          status: 'done',
          result
        }
        if (result.ok && !isPrefixInList(candidate.prefix)) {
          appendCustomMirror(candidate.name, candidate.prefix, result)
          autoAdded++
        }
        discoverProgress.done++
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, () => worker()))
    discoverResults.value = [...discoverResults.value].sort((a, b) => discoverRank(b) - discoverRank(a))
    const available = discoverResults.value.filter(r => r.result?.ok).length
    const partial = discoverResults.value.filter(
      r => r.status === 'done' && r.result && !r.result.ok && (r.result.apiOk || r.result.downloadOk)
    ).length
    const unavailable = discoverResults.value.filter(
      r => r.status === 'done' && r.result && !r.result.apiOk && !r.result.downloadOk
    ).length
    discoverSummary.value = `共测试 ${candidates.length} 个：可用 ${available}，部分可用 ${partial}，不可用 ${unavailable}${
      autoAdded ? `；已自动添加 ${autoAdded} 个可用代理到自定义列表` : ''
    }`
    if (autoAdded > 0) {
      ElMessage.success(`找到 ${available} 个可用代理，已自动添加 ${autoAdded} 个到自定义列表，请点击「保存并应用」`)
    } else if (available > 0) {
      ElMessage.info(`找到 ${available} 个可用代理，但均已在列表中`)
    } else if (partial > 0) {
      ElMessage.warning('未找到完全可用代理；部分可用代理可在结果列表中手动添加')
    } else {
      ElMessage.warning('未找到可用公共代理，请稍后重试或手动填写自定义镜像')
    }
  } finally {
    discovering.value = false
  }
}

async function testEntry(entry: MirrorEntry, silent = false): Promise<MirrorTestResult | null> {
  if (isTesting(entry.key)) return null
  if (!entry.prefix) {
    if (!silent) ElMessage.warning(`「${entry.name}」的镜像前缀无效`)
    return null
  }
  setTesting(entry.key, true)
  try {
    const res = await testMirror(entry.prefix)
    testResults[entry.key] = res
    if (form.presetId === entry.key) testResult.value = res
    if (!silent) {
      if (res.ok) ElMessage.success(`「${entry.name}」测试通过：${res.summary}`)
      else ElMessage.warning(`「${entry.name}」测试未完全通过：${res.summary}`)
    }
    return res
  } finally {
    setTesting(entry.key, false)
  }
}

async function onTestAll() {
  if (testingAll.value) return
  const entries = allEntries.value.filter(e => !!e.prefix)
  if (!entries.length) {
    ElMessage.warning('没有可测试的镜像线路')
    return
  }
  testingAll.value = true
  testedCount.value = 0
  const queue = [...entries]
  let okCount = 0
  let partialCount = 0
  const worker = async () => {
    while (queue.length) {
      const entry = queue.shift()
      if (!entry) break
      const res = await testEntry(entry, true)
      if (res?.ok) okCount++
      else if (res && (res.apiOk || res.downloadOk)) partialCount++
      testedCount.value++
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, () => worker()))
    const failed = entries.length - okCount - partialCount
    const msg = `测试完成：可用 ${okCount}，部分可用 ${partialCount}，不可用 ${failed}`
    if (failed > 0 || partialCount > 0) ElMessage.warning(msg)
    else ElMessage.success(msg)
  } finally {
    testingAll.value = false
  }
}

async function onTestDraft() {
  const prefix = normalizeMirrorPrefix(customForm.prefix)
  if (!prefix) {
    ElMessage.warning('请先填写有效的 https 镜像前缀')
    return
  }
  testingDraft.value = true
  draftTestResult.value = null
  try {
    draftTestResult.value = await testMirror(prefix)
    if (draftTestResult.value.ok) ElMessage.success(`测试通过：${draftTestResult.value.summary}`)
    else ElMessage.warning(`测试未完全通过：${draftTestResult.value.summary}`)
  } finally {
    testingDraft.value = false
  }
}

function mirrorHost(prefix: string): string {
  try {
    return new URL(normalizeMirrorPrefix(prefix) || prefix).host
  } catch {
    return prefix
  }
}

function syncFormFromStore() {
  const next = cloneConfig(store.config)
  Object.assign(form, next)
}

function resetCustomForm() {
  customForm.name = ''
  customForm.prefix = ''
  editingCustomId.value = ''
}

function selectCustom(m: CustomMirror) {
  form.presetId = customMirrorKey(m.id)
  testResult.value = null
}

function editCustom(m: CustomMirror) {
  editingCustomId.value = m.id
  customForm.name = m.name
  customForm.prefix = m.prefix
}

function cancelCustomEdit() {
  resetCustomForm()
}

function submitCustom() {
  const name = customForm.name.trim()
  const prefix = normalizeMirrorPrefix(customForm.prefix)
  if (!name) {
    ElMessage.warning('请填写自定义镜像名称')
    return
  }
  if (!prefix) {
    ElMessage.error('镜像前缀无效，需为 https:// 开头的地址')
    return
  }
  const duplicate = form.customMirrors.find(
    m => m.id !== editingCustomId.value && normalizeMirrorPrefix(m.prefix) === prefix
  )
  if (duplicate) {
    ElMessage.warning(`该前缀已存在：${duplicate.name}`)
    return
  }
  if (editingCustomId.value) {
    const target = form.customMirrors.find(m => m.id === editingCustomId.value)
    if (target) {
      if (target.prefix !== prefix) delete testResults[customMirrorKey(target.id)]
      target.name = name
      target.prefix = prefix
    }
    ElMessage.success('自定义镜像已更新，点击「保存并应用」后生效')
  } else {
    const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    form.customMirrors.push({ id, name, prefix })
    // 新增后自动选中，便于立即测试/保存
    form.presetId = customMirrorKey(id)
    ElMessage.success('已添加自定义镜像并选中，点击「保存并应用」后生效')
  }
  testResult.value = testResults[form.presetId] || null
  draftTestResult.value = null
  resetCustomForm()
}

async function removeCustom(m: CustomMirror) {
  try {
    await ElMessageBox.confirm(`删除自定义镜像「${m.name}」？`, '删除自定义镜像', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  const index = form.customMirrors.findIndex(x => x.id === m.id)
  if (index >= 0) form.customMirrors.splice(index, 1)
  delete testResults[customMirrorKey(m.id)]
  if (form.presetId === customMirrorKey(m.id)) {
    form.presetId = DEFAULT_ACCELERATOR_CONFIG.presetId
  }
  if (editingCustomId.value === m.id) resetCustomForm()
  testResult.value = testResults[form.presetId] || null
  ElMessage.success('已删除，点击「保存并应用」后生效')
}

async function onToggleEnabled(value: string | number | boolean) {
  const next = !!value
  if (!next) {
    // 关闭加速立即生效并持久化，避免开关已关但运行中的配置仍是开启状态
    form.enabled = false
    skipNextStoreSync = true
    await store.update({ enabled: false })
    ElMessage.success('公共加速已关闭，当前直连 GitHub')
    await logStore.write({
      module: 'settings',
      action: '关闭公共加速',
      detail: '关闭公共加速（直连 GitHub）',
      level: 'info'
    })
    return
  }
  if (!selectedPrefix.value) {
    ElMessage.warning('请先选择或填写有效的 https 镜像前缀')
    form.enabled = false
    return
  }
  try {
    await ElMessageBox.confirm(
      '开启后，所有 GitHub 请求（包括携带 PAT 的 API、私有仓库、Action Artifact、文件下载等）都会经过第三方公共镜像；镜像运营方可能看到 Authorization 与私有内容。SSH 地址不受公共镜像加速。确认开启？',
      '开启全量公共加速',
      {
        type: 'warning',
        confirmButtonText: '我已知晓并开启',
        cancelButtonText: '取消'
      }
    )
  } catch {
    form.enabled = false
    return
  }
  form.enabled = true
  // 开启时也立即校验并应用当前表单配置，保证开关状态与实际生效线路一致
  const ok = await persistForm()
  if (!ok) {
    form.enabled = false
    return
  }
  await afterApplied()
}

async function onTest() {
  const prefix = selectedPrefix.value
  if (!prefix) {
    ElMessage.warning('请先选择或填写有效的 https 镜像前缀')
    return
  }
  testing.value = true
  testResult.value = null
  const key = form.presetId
  try {
    const res = await testMirror(prefix)
    testResult.value = res
    testResults[key] = res
    if (res.ok) ElMessage.success(`线路测试通过：${res.summary}`)
    else ElMessage.warning(`线路测试未完全通过：${res.summary}`)
  } finally {
    testing.value = false
  }
}

async function persistForm(): Promise<boolean> {
  // 校验并规范化全部自定义镜像
  const previousPrefixes = new Map(form.customMirrors.map(m => [m.id, normalizeMirrorPrefix(m.prefix)]))
  const cleaned: CustomMirror[] = []
  for (const m of form.customMirrors) {
    const name = m.name.trim()
    const prefix = normalizeMirrorPrefix(m.prefix)
    if (!name) {
      ElMessage.error('存在未填写名称的自定义镜像，请编辑或删除')
      return false
    }
    if (!prefix) {
      ElMessage.error(`自定义镜像「${name}」的前缀无效，需为 https:// 开头`)
      return false
    }
    if (previousPrefixes.get(m.id) !== prefix) delete testResults[customMirrorKey(m.id)]
    cleaned.push({ id: m.id, name, prefix })
  }
  if (form.enabled && !selectedPrefix.value) {
    ElMessage.error('当前未配置有效的镜像前缀，无法开启公共加速')
    return false
  }
  saving.value = true
  try {
    await store.update({ ...form, customMirrors: cleaned })
    return true
  } finally {
    saving.value = false
  }
}

async function afterApplied() {
  const name = store.activeMirror?.name || (form.enabled ? '未生效' : '直连')
  ElMessage.success(store.enabled ? `公共加速已开启：${name}` : '公共加速已关闭，当前直连 GitHub')
  await logStore.write({
    module: 'settings',
    action: '更新公共加速配置',
    detail: store.enabled ? `开启公共加速，线路：${name}` : '关闭公共加速（直连）',
    level: store.enabled ? 'warning' : 'info'
  })
}

async function onSave() {
  const ok = await persistForm()
  if (!ok) return
  await afterApplied()
}

async function onReset() {
  try {
    await ElMessageBox.confirm('将恢复为默认配置（关闭公共加速、清空自定义镜像），确认继续？', '恢复默认', {
      type: 'warning',
      confirmButtonText: '恢复默认',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  await store.reset()
  for (const key of Object.keys(testResults)) delete testResults[key]
  testingKeys.value = []
  testingAll.value = false
  discoverResults.value = []
  discoverSummary.value = ''
  discoverProgress.done = 0
  discoverProgress.total = 0
  draftTestResult.value = null
  Object.assign(form, cloneConfig(DEFAULT_ACCELERATOR_CONFIG))
  resetCustomForm()
  testResult.value = null
  ElMessage.success('已恢复默认：公共加速已关闭')
  await logStore.write({
    module: 'settings',
    action: '重置公共加速配置',
    detail: '已恢复默认并关闭公共加速',
    level: 'info'
  })
}

let skipNextStoreSync = false

watch(
  () => store.config,
  () => {
    if (skipNextStoreSync) {
      skipNextStoreSync = false
      return
    }
    syncFormFromStore()
  },
  { deep: true }
)

watch(
  () => form.presetId,
  key => {
    testResult.value = testResults[key] || null
  }
)

watch(
  () => customForm.prefix,
  () => {
    draftTestResult.value = null
  }
)

onMounted(async () => {
  await store.init()
  syncFormFromStore()
})
</script>

<style scoped>
.acc-settings {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  margin-bottom: 14px;
  padding: 16px 18px;
}
.acc-settings__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-color);
  flex-wrap: wrap;
}
.acc-settings__title .sub,
.acc-custom__title .sub {
  font-weight: 400;
  font-size: 12px;
  color: var(--text-secondary);
}
.acc-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px dashed var(--border-color);
}
.acc-row__label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13.5px;
}
.acc-row__control {
  flex-shrink: 0;
}
.acc-tip {
  font-size: 12px;
  color: var(--text-secondary);
  padding: 8px 0 2px;
  line-height: 1.5;
}
.acc-custom {
  margin: 12px 0 4px;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-page);
}
.acc-custom__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.acc-custom__title {
  font-size: 13.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 0;
}
.acc-discover {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--border-color);
}
.acc-discover__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
  font-size: 12px;
}
.acc-discover__title {
  font-weight: 700;
  color: var(--text-main);
}
.acc-discover__summary {
  color: var(--text-secondary);
  line-height: 1.5;
}
.acc-discover__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 320px;
  overflow: auto;
}
.acc-discover__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 9px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--bg-card);
}
.acc-discover__info {
  min-width: 0;
  flex: 1;
}
.acc-discover__name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-main);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.acc-custom__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
}
.acc-custom__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--bg-card);
}
.acc-custom__item.is-active {
  border-color: rgba(0, 148, 88, 0.45);
  box-shadow: inset 3px 0 0 var(--color-primary);
}
.acc-custom__info {
  min-width: 0;
  flex: 1;
}
.acc-custom__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-main);
  display: flex;
  align-items: center;
  gap: 6px;
}
.acc-custom__tag {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 4px;
  color: var(--color-primary);
  background: rgba(0, 148, 88, 0.1);
  border: 1px solid rgba(0, 148, 88, 0.25);
}
.acc-custom__prefix {
  display: block;
  margin-top: 3px;
  font-family: Consolas, monospace;
  font-size: 12px;
  color: var(--text-secondary);
  word-break: break-all;
}
.acc-custom__ops {
  flex: none;
  display: flex;
  gap: 6px;
  align-items: center;
}
.acc-custom__empty {
  font-size: 12px;
  color: var(--text-secondary);
  padding: 4px 0 10px;
}
.acc-custom__form {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.acc-draft-result {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 10px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--bg-card);
  font-size: 12px;
  color: var(--text-main);
}
.acc-draft-result.is-ok {
  border-color: rgba(0, 148, 88, 0.4);
}
.acc-draft-result__text {
  word-break: break-all;
  line-height: 1.5;
}
.acc-status {
  margin: 12px 0 4px;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-page);
}
.acc-status__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.acc-status__head .acc-custom__title {
  margin-bottom: 0;
}
.acc-status__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.acc-status__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--bg-card);
}
.acc-status__item.is-active {
  border-color: rgba(0, 148, 88, 0.45);
  box-shadow: inset 3px 0 0 var(--color-primary);
}
.acc-status__info {
  min-width: 0;
  flex: 1;
}
.acc-status__name {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-main);
}
.acc-status__detail {
  margin-top: 3px;
  font-size: 11px;
  color: var(--text-secondary);
  line-height: 1.5;
  word-break: break-all;
}
.acc-status__ops {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.acc-alert {
  margin-top: 10px;
}
.acc-preview {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--bg-page);
  border: 1px solid var(--border-color);
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: 12px;
}
.acc-preview__label {
  color: var(--text-secondary);
  flex: none;
}
.acc-preview code {
  font-family: Consolas, monospace;
  word-break: break-all;
  color: var(--text-main);
}
.acc-test-result {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--bg-page);
  border: 1px solid var(--border-color);
  font-size: 12px;
  line-height: 1.8;
  color: var(--text-main);
}
.acc-test-result.is-ok {
  border-color: rgba(0, 148, 88, 0.4);
}
.acc-test-result__title {
  font-weight: 700;
}
.acc-test-result__hint {
  margin-top: 4px;
  color: var(--text-secondary);
}
.acc-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 14px;
}
.desc {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.5;
}
@media (max-width: 768px) {
  .acc-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .acc-row__control,
  .acc-row .el-input {
    width: 100% !important;
  }
  .acc-custom__item,
  .acc-status__item,
  .acc-discover__item {
    flex-direction: column;
    align-items: flex-start;
  }
  .acc-custom__ops,
  .acc-status__ops {
    width: 100%;
    flex-wrap: wrap;
  }
  .acc-custom__form :deep(.el-input) {
    width: 100% !important;
  }
}
</style>
