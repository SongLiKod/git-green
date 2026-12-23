import axios from 'axios'
import {
  accelerateRequestUrl,
  acceleratorConfig,
  notifyMirrorFallback
} from '@/utils/githubAccelerator'

/** 请求性能运行时配置（由设置页 useSettingsStore.applyRuntime 写入） */
export const requestRuntime = {
  /** 单次请求超时（毫秒） */
  timeout: 30000,
  /** 失败重试次数（429/5xx/网络错误时指数退避重试） */
  retryTimes: 0,
  /** 最大并发请求数 */
  concurrency: 4
}

/** 并发门闩：超过上限的请求排队等待，避免触发 GitHub 限流 */
let activeCount = 0
const waiters: (() => void)[] = []

async function acquire(): Promise<void> {
  if (activeCount < requestRuntime.concurrency) {
    activeCount++
    return
  }
  await new Promise<void>(resolve => waiters.push(resolve))
  activeCount++
}

function release(): void {
  activeCount--
  const next = waiters.shift()
  if (next) next()
}

const service = axios.create({
  baseURL: 'https://api.github.com',
  timeout: 30000
})

/** 将请求配置还原为调用方最初传入的完整 URL（重试/回退时复用） */
function buildOriginalFullUrl(config: any): string {
  const raw = String(config.__rawFullUrl || config.url || '')
  if (/^https?:\/\//i.test(raw)) return raw
  const base = String(config.__rawBaseURL ?? config.baseURL ?? '').replace(/\/$/, '')
  return `${base}/${raw.replace(/^\//, '')}`
}

function applyRequestUrl(config: any) {
  if (!config.__rawFullUrl) {
    const base = String(config.baseURL || '').replace(/\/$/, '')
    const path = String(config.url || '')
    config.__rawBaseURL = config.baseURL || ''
    config.__rawFullUrl = /^https?:\/\//i.test(path) ? path : `${base}/${path.replace(/^\//, '')}`
  }
  const rawUrl = buildOriginalFullUrl(config)
  if (config.__bypassAccelerator) {
    config.baseURL = config.__rawBaseURL || ''
    config.url = rawUrl
    config.__usedMirror = false
    config.__bypassAccelerator = false
    config.__forceDirect = true
    return
  }
  if (config.__forceDirect) {
    config.baseURL = config.__rawBaseURL || ''
    config.url = rawUrl
    config.__usedMirror = false
    return
  }
  const effective = accelerateRequestUrl(rawUrl)
  if (effective !== rawUrl) {
    config.__usedMirror = true
    config.baseURL = ''
    config.url = effective
  } else {
    config.__usedMirror = false
    // 未走加速时保持原 baseURL + 相对 path，避免改变原有请求形态
    config.baseURL = config.__rawBaseURL || ''
    config.url = String(config.__rawPath ?? config.url ?? '')
  }
}

const MIRROR_FALLBACK_STATUS = new Set([403, 404, 405, 502, 503, 504])

service.interceptors.request.use(async config => {
  // 防浏览器 HTTP 缓存：给走 API 的 JSON GET 追加时间戳参数（避开 CORS 预检，不影响 blob 下载）
  const isGet = (config.method || 'get').toLowerCase() === 'get'
  const anyConfig = config as any
  if (anyConfig.__rawPath === undefined) anyConfig.__rawPath = config.url
  const rawBase = anyConfig.__rawBaseURL ?? config.baseURL
  const viaApi = rawBase === 'https://api.github.com' && config.responseType !== 'blob'
  if (isGet && viaApi) {
    config.params = { ...(config.params || {}), _: Date.now() }
  }
  applyRequestUrl(config)
  await acquire()
  ;(config as any).__gated = true
  return config
})

service.interceptors.response.use(
  res => {
    if ((res.config as any).__gated) release()
    // 带上响应头：blob 下载需要读 Content-Range/Content-Length 才能判断续传是否收齐
    return { code: 200, msg: 'success', data: res.data, headers: res.headers } as any
  },
  async err => {
    const cfg = err.config
    const status = err.response?.status
    // 公共镜像失败时默认回退直连 GitHub（仅一次），并提示用户
    if (
      cfg &&
      cfg.__usedMirror &&
      acceleratorConfig.value.fallbackDirect &&
      (!err.response || MIRROR_FALLBACK_STATUS.has(status))
    ) {
      const originalUrl = cfg.__rawFullUrl || cfg.url
      if (cfg.__gated) {
        release()
        cfg.__gated = false
      }
      cfg.__usedMirror = false
      cfg.__bypassAccelerator = true
      notifyMirrorFallback(originalUrl)
      try {
        return await service(cfg)
      } catch (directErr: any) {
        // 直连也失败：继续走下方错误映射（并保留 __gated 计数一致性）
        err = directErr
      }
    }
    if (err.config?.__gated) release()
    const finalCfg = err.config
    const finalStatus = err.response?.status
    const rateLimited = finalStatus === 403 && err.response?.headers?.['x-ratelimit-remaining'] === '0'
    const retryable = !err.response || finalStatus >= 500 || rateLimited
    if (finalCfg && retryable && requestRuntime.retryTimes > 0) {
      finalCfg.__retry = (finalCfg.__retry || 0) + 1
      if (finalCfg.__retry <= requestRuntime.retryTimes) {
        await new Promise(resolve => setTimeout(resolve, 500 * Math.pow(2, finalCfg.__retry - 1)))
        return service(finalCfg)
      }
    }
    const c = finalStatus
    const d = err.response?.data
    let detail = typeof d?.message === 'string' ? d.message : ''
    // blob 响应（下载/原始字节）的错误体也是 Blob，读出来才有可读的 GitHub 错误信息
    if (!detail && typeof Blob !== 'undefined' && d instanceof Blob && d.type.includes('json')) {
      try {
        const parsed = JSON.parse(await d.text())
        if (typeof parsed?.message === 'string') detail = parsed.message
      } catch {
        /* 错误体不是合法 JSON 时忽略 */
      }
    }
    const subErrors = Array.isArray(d?.errors) ? d.errors.map((e: any) => e?.message).filter(Boolean) : []
    if (subErrors.length) detail = subErrors.join('；')
    const withDetail = (msg: string) => (detail && detail !== 'Unprocessable Entity' ? `${msg}：${detail}` : msg)
    if (c === 401) return { code: 401, msg: withDetail('Token失效'), detail }
    if (c === 403) return { code: 403, msg: withDetail('请求限流或权限不足'), detail }
    if (c === 409) return { code: 409, msg: withDetail('操作冲突'), detail }
    if (c === 422) return { code: 422, msg: withDetail('请求参数或操作状态不合法'), detail }
    if (detail && detail !== 'Unprocessable Entity') return { code: 500, msg: detail, detail }
    const netMsg = typeof err.message === 'string' && err.message ? err.message : ''
    if (finalCfg?.__usedMirror && !err.response) {
      return { code: 500, msg: `公共镜像请求失败：${netMsg || '网络异常'}` }
    }
    if (netMsg && netMsg !== 'Request failed with status code undefined') return { code: 500, msg: netMsg }
    return { code: 500, msg: '请求异常' }
  }
)

/** API 统一返回结构：200成功 / 401 Token失效 / 403 限流或权限不足 / 409 冲突（如同步上游时有冲突）/ 422 参数或状态不合法 / 500 网络服务异常 */
export interface ApiResult<T = any> {
  code: number
  msg: string
  data?: T
  /** 原始响应头（仅成功时返回；blob 下载用于读取 Content-Range 判断续传进度） */
  headers?: Record<string, any>
  /** GitHub 原始错误信息（如判断 Token 是否 expired） */
  detail?: string
}

/** PAT 认证头 */
export function auth(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` }
}

/** 路径分段编码（分支名/文件路径含斜杠与特殊字符时安全） */
export function encPath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

export default service
