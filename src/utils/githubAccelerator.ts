/**
 * GitHub 公共加速线路运行时。
 *
 * 设计目标：
 * - 只支持公共 GitHub 加速镜像（不做本机 HTTP/SOCKS 代理）；
 * - 开启后默认将所有 GitHub 请求改写为「镜像前缀 + 原始 URL」；
 * - 对用户展示的链接按类型解析：资源/克隆可加速，SSH 与网页链接不加速；
 * - 镜像失败时可按配置自动回退直连，并通过事件提示用户。
 */
import { ref } from 'vue'
import { GITHUB_MIRROR_PRESETS, CUSTOM_MIRROR_ID, type GitHubMirrorPreset } from '@/config/githubMirrors'

export interface CustomMirror {
  id: string
  name: string
  prefix: string
}

export interface AcceleratorConfig {
  /** 是否启用公共加速 */
  enabled: boolean
  /** 内置镜像 id，或自定义镜像的 `custom:<id>` */
  presetId: string
  /** 旧版单自定义前缀字段（保留用于迁移，新配置不再写入） */
  customPrefix: string
  /** 自定义镜像列表，可添加多个并选择一个使用 */
  customMirrors: CustomMirror[]
  /** 镜像请求失败时是否自动回退直连 GitHub */
  fallbackDirect: boolean
}

export interface ActiveMirror {
  id: string
  name: string
  prefix: string
}

export const CUSTOM_MIRROR_PREFIX = 'custom:'

export function customMirrorKey(id: string): string {
  return `${CUSTOM_MIRROR_PREFIX}${id}`
}

export type LinkKind = 'resource' | 'clone' | 'page' | 'ssh'

const CONFIG_KEY = 'gitgreen_github_accelerator'

export const DEFAULT_ACCELERATOR_CONFIG: AcceleratorConfig = {
  enabled: false,
  presetId: GITHUB_MIRROR_PRESETS[0].id,
  customPrefix: '',
  customMirrors: [],
  fallbackDirect: true
}

function sanitizeCustomMirrors(raw: any): CustomMirror[] {
  if (!Array.isArray(raw)) return []
  const list: CustomMirror[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    if (seen.has(id)) continue
    const prefixRaw = typeof item.prefix === 'string' ? item.prefix.trim() : ''
    const prefix = normalizeMirrorPrefix(prefixRaw)
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : ''
    if (!prefix) continue
    let host = ''
    try {
      host = new URL(prefix).host
    } catch {
      continue
    }
    seen.add(id)
    list.push({ id, name: name || host || '自定义镜像', prefix })
  }
  return list
}

function sanitizeConfig(raw: any): AcceleratorConfig {
  const merged: AcceleratorConfig = {
    ...DEFAULT_ACCELERATOR_CONFIG,
    ...(raw && typeof raw === 'object' ? raw : {})
  }
  const rawEnabled = raw && typeof raw === 'object' ? raw.enabled : undefined
  merged.enabled = rawEnabled === true || rawEnabled === 'true' || rawEnabled === 1
  merged.fallbackDirect = merged.fallbackDirect !== false
  merged.customMirrors = sanitizeCustomMirrors(merged.customMirrors)
  merged.customPrefix = typeof merged.customPrefix === 'string' ? merged.customPrefix.trim() : ''

  // 兼容旧版单自定义配置：迁移为一条自定义镜像并自动选中
  if (merged.presetId === CUSTOM_MIRROR_ID) {
    const legacyPrefix = normalizeMirrorPrefix(merged.customPrefix)
    if (legacyPrefix) {
      let legacy = merged.customMirrors.find(m => m.prefix === legacyPrefix)
      if (!legacy) {
        let host = ''
        try {
          host = new URL(legacyPrefix).host
        } catch {
          host = '自定义镜像'
        }
        legacy = {
          id: 'legacy-custom',
          name: host || '自定义镜像',
          prefix: legacyPrefix
        }
        merged.customMirrors.push(legacy)
      }
      merged.presetId = customMirrorKey(legacy.id)
    } else {
      merged.presetId = DEFAULT_ACCELERATOR_CONFIG.presetId
    }
    merged.customPrefix = ''
  }

  if (typeof merged.presetId !== 'string' || !merged.presetId) merged.presetId = DEFAULT_ACCELERATOR_CONFIG.presetId
  if (merged.presetId.startsWith(CUSTOM_MIRROR_PREFIX)) {
    const id = merged.presetId.slice(CUSTOM_MIRROR_PREFIX.length)
    if (!merged.customMirrors.some(m => m.id === id)) {
      merged.presetId = DEFAULT_ACCELERATOR_CONFIG.presetId
    }
  } else if (!GITHUB_MIRROR_PRESETS.some(p => p.id === merged.presetId)) {
    merged.presetId = DEFAULT_ACCELERATOR_CONFIG.presetId
  }
  return merged
}

export function loadAcceleratorConfig(): AcceleratorConfig {
  try {
    return sanitizeConfig(JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'))
  } catch {
    return { ...DEFAULT_ACCELERATOR_CONFIG }
  }
}

/** 全局响应式配置，供请求层与 UI 直接读取 */
export const acceleratorConfig = ref<AcceleratorConfig>(loadAcceleratorConfig())

export function setAcceleratorConfig(patch: Partial<AcceleratorConfig>): AcceleratorConfig {
  acceleratorConfig.value = sanitizeConfig({ ...acceleratorConfig.value, ...patch })
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(acceleratorConfig.value))
  } catch {
    /* 忽略本地存储异常 */
  }
  return acceleratorConfig.value
}

export function resetAcceleratorConfig(): AcceleratorConfig {
  acceleratorConfig.value = { ...DEFAULT_ACCELERATOR_CONFIG, customMirrors: [] }
  try {
    localStorage.removeItem(CONFIG_KEY)
  } catch {
    /* ignore */
  }
  return acceleratorConfig.value
}

/** 规范化镜像前缀：仅接受 https，自动补末尾 / */
export function normalizeMirrorPrefix(raw: string): string {
  const text = String(raw || '').trim()
  if (!text) return ''
  try {
    const parsed = new URL(text)
    // 仅允许 https，避免明文传输 Token 与内容
    if (parsed.protocol !== 'https:') return ''
    // 只保留 origin + pathname，去掉误填的 query / hash
    const pathname = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`
    return `${parsed.origin}${pathname}`
  } catch {
    return ''
  }
}

export function getMirrorPresetById(id: string): GitHubMirrorPreset | undefined {
  return GITHUB_MIRROR_PRESETS.find(p => p.id === id)
}

/** 取当前生效的镜像（未启用或前缀非法时返回 null） */
export function getActiveMirror(config: AcceleratorConfig = acceleratorConfig.value): ActiveMirror | null {
  if (!config?.enabled) return null
  if (config.presetId.startsWith(CUSTOM_MIRROR_PREFIX)) {
    const id = config.presetId.slice(CUSTOM_MIRROR_PREFIX.length)
    const custom = (config.customMirrors || []).find(m => m.id === id)
    if (!custom) return null
    const prefix = normalizeMirrorPrefix(custom.prefix)
    if (!prefix) return null
    let host = ''
    try {
      host = new URL(prefix).host
    } catch {
      return null
    }
    return {
      id: config.presetId,
      name: custom.name?.trim() || host || '自定义镜像',
      prefix
    }
  }
  const preset = getMirrorPresetById(config.presetId)
  if (!preset) return null
  const prefix = normalizeMirrorPrefix(preset.prefix)
  if (!prefix) return null
  return { id: preset.id, name: preset.name, prefix }
}

export function isAcceleratorEnabled(): boolean {
  return !!getActiveMirror()
}

const GITHUB_EXACT_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'api.github.com',
  'codeload.github.com',
  'raw.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'gist.githubusercontent.com',
  'api.github.com'
])

export function isGitHubHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (GITHUB_EXACT_HOSTS.has(host)) return true
  return host.endsWith('.githubusercontent.com')
}

function isGitHubUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    return isGitHubHost(parsed.hostname)
  } catch {
    return false
  }
}

/** 是否已经带有任一已知镜像前缀，避免二次拼接 */
export function isAlreadyAccelerated(url: string): boolean {
  if (!url) return false
  const prefixes = GITHUB_MIRROR_PRESETS.map(p => p.prefix)
  for (const m of acceleratorConfig.value.customMirrors || []) {
    const p = normalizeMirrorPrefix(m.prefix)
    if (p) prefixes.push(p)
  }
  const active = getActiveMirror()
  if (active) prefixes.push(active.prefix)
  return prefixes.some(p => p && url.startsWith(p))
}

/**
 * 请求层使用：把所有 GitHub 请求改写为镜像前缀 + 原始 URL。
 * 非 GitHub（如 EmailJS）与已经改写的地址保持不变。
 */
export function accelerateRequestUrl(url: string): string {
  const mirror = getActiveMirror()
  if (!mirror) return url
  if (!url || isAlreadyAccelerated(url) || !isGitHubUrl(url)) return url
  return `${mirror.prefix}${url}`
}

/**
 * 展示/交互链接使用：
 * - resource：Release 资产、源码包、Raw、Artifact、文件下载等可加速；
 * - clone：HTTPS Git 克隆地址可加速；
 * - page：GitHub 网页链接不加速；
 * - ssh：SSH 协议无法经由 HTTP 镜像加速，始终保持原地址。
 */
export function accelerateDisplayUrl(url: string, kind: LinkKind = 'resource'): string {
  const mirror = getActiveMirror()
  if (!mirror) return url
  if (!url || kind === 'page' || kind === 'ssh') return url
  if (isAlreadyAccelerated(url) || !isGitHubUrl(url)) return url
  try {
    const parsed = new URL(url)
    // 仅对 GitHub 域名做展示加速；raw/API/资源域直接允许
    if (parsed.hostname.toLowerCase() === 'github.com' || parsed.hostname.toLowerCase() === 'www.github.com') {
      const p = parsed.pathname.toLowerCase()
      const isResource =
        p.includes('/releases/download/') ||
        p.includes('/archive/') ||
        p.includes('/raw/') ||
        p.endsWith('.git') ||
        p.includes('.git/')
      if (kind === 'resource' && !isResource) return url
      if (kind === 'clone' && !p.endsWith('.git')) return url
    }
    return `${mirror.prefix}${url}`
  } catch {
    return url
  }
}

/** 用于 Electron 主进程 CORS 注入的白名单主机 */
export function getAcceleratorHosts(): string[] {
  const mirror = getActiveMirror()
  if (!mirror) return []
  try {
    return [new URL(mirror.prefix).hostname]
  } catch {
    return []
  }
}

/** 正在测试的镜像主机引用计数（并发测试时避免 Electron 白名单互相覆盖） */
const testingMirrorHosts = new Map<string, number>()

/** 将当前生效镜像主机 + 正在测试的镜像主机一起同步给 Electron 主进程 */
export async function syncElectronAcceleratorHosts(): Promise<void> {
  const hosts = new Set<string>(getAcceleratorHosts())
  for (const host of testingMirrorHosts.keys()) {
    if (testingMirrorHosts.get(host)! > 0) hosts.add(host)
  }
  try {
    await window.electronAPI?.accelerator?.setHosts([...hosts])
  } catch {
    /* ignore */
  }
}

async function acquireTestingHost(host: string): Promise<void> {
  if (!host) return
  testingMirrorHosts.set(host, (testingMirrorHosts.get(host) || 0) + 1)
  await syncElectronAcceleratorHosts()
}

async function releaseTestingHost(host: string): Promise<void> {
  if (!host) return
  const next = (testingMirrorHosts.get(host) || 1) - 1
  if (next <= 0) testingMirrorHosts.delete(host)
  else testingMirrorHosts.set(host, next)
  await syncElectronAcceleratorHosts()
}

export function mirrorPrefixHost(prefix: string): string {
  try {
    const normalized = normalizeMirrorPrefix(prefix)
    return normalized ? new URL(normalized).hostname : ''
  } catch {
    return ''
  }
}

export interface MirrorTestResult {
  ok: boolean
  apiOk: boolean
  downloadOk: boolean
  apiMs: number
  downloadMs: number
  apiError: string
  downloadError: string
  error: string
  summary: string
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { signal: controller.signal, redirect: 'follow' })
  } finally {
    window.clearTimeout(timer)
  }
}

/** 测试镜像连通性：API 与公开 Raw 文件两类探测，全部不带 Token */
export async function testMirror(prefix: string, timeoutMs = 9000): Promise<MirrorTestResult> {
  const normalized = normalizeMirrorPrefix(prefix)
  const result: MirrorTestResult = {
    ok: false,
    apiOk: false,
    downloadOk: false,
    apiMs: 0,
    downloadMs: 0,
    apiError: '',
    downloadError: '',
    error: '',
    summary: ''
  }
  if (!normalized) {
    result.error = '镜像前缀无效，需为 https:// 开头的地址'
    result.apiError = result.error
    result.downloadError = result.error
    result.summary = result.error
    return result
  }

  // Electron 端临时把待测镜像加入 CORS 注入白名单（多个并发测试使用引用计数，互不覆盖）
  const electronHost = mirrorPrefixHost(normalized)
  await acquireTestingHost(electronHost)

  const run = async (target: string): Promise<{ ok: boolean; ms: number; error: string }> => {
    const start = performance.now()
    try {
      const res = await fetchWithTimeout(target, timeoutMs)
      const ms = Math.round(performance.now() - start)
      if (!res.ok) return { ok: false, ms, error: `HTTP ${res.status}` }
      // 部分镜像 API 返回 200 但内容是错误页，简单读一小段确认非空
      const text = await res.text()
      if (!text || text.length < 2) return { ok: false, ms, error: '镜像返回空内容' }
      return { ok: true, ms, error: '' }
    } catch (e: any) {
      const ms = Math.round(performance.now() - start)
      const isAbort = e?.name === 'AbortError'
      return {
        ok: false,
        ms,
        error: isAbort ? '请求超时' : String(e?.message || e || '网络/跨域失败')
      }
    }
  }

  try {
    const apiTarget = `${normalized}https://api.github.com/rate_limit`
    const downloadTarget = `${normalized}https://raw.githubusercontent.com/github/gitignore/main/Node.gitignore`
    const [api, dl] = await Promise.all([run(apiTarget), run(downloadTarget)])
    result.apiOk = api.ok
    result.apiMs = api.ms
    result.apiError = api.error
    result.downloadOk = dl.ok
    result.downloadMs = dl.ms
    result.downloadError = dl.error
    result.ok = api.ok && dl.ok
    if (result.ok) {
      result.summary = `可用：API ${result.apiMs}ms · 下载 ${result.downloadMs}ms`
    } else {
      const parts: string[] = []
      parts.push(api.ok ? `API 可用（${result.apiMs}ms）` : `API 不可用：${api.error}`)
      parts.push(dl.ok ? `下载可用（${result.downloadMs}ms）` : `下载不可用：${dl.error}`)
      result.error = parts.join('；')
      result.summary = result.error
    }
  } finally {
    await releaseTestingHost(electronHost)
  }
  return result
}

export function notifyMirrorFallback(originalUrl: string) {
  // 已关闭公共加速时不再弹出回退提示；也避免关闭后遗留的在途请求/重试误报
  if (!getActiveMirror()) return
  try {
    window.dispatchEvent(
      new CustomEvent('gitgreen:accelerator-fallback', {
        detail: { url: originalUrl }
      })
    )
  } catch {
    /* ignore */
  }
}
