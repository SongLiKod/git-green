/**
 * 本地数据层：IndexedDB（操作日志 / 下载记录）+ 备份还原 + 数据重置
 * 全部数据仅存本机，不上传任何第三方服务器。
 */
import * as crypto from './crypto'
import { decryptPAT } from './crypto'
import { getEmailSettings, saveEmailSettings, type EmailSettings } from './emailService'
import { loadAcceleratorConfig, setAcceleratorConfig } from './githubAccelerator'

const DB_NAME = 'gitgreen'
const DB_VERSION = 4
const STORE_LOGS = 'logs'
const STORE_DOWNLOADS = 'downloads'
/** 下载分片暂存（断点续传用，value 直接是 Blob） */
const STORE_PARTS = 'parts'
/** 项目动态通知（收藏 / Fork），本地持久化 */
const STORE_NOTICES = 'notices'

export interface OpLog {
  id: string
  time: number
  module: string
  action: string
  detail: string
  level: 'info' | 'success' | 'warning' | 'error'
}

export interface DownloadRecord {
  id: string
  filename: string
  percent: number
  status: 'downloading' | 'done' | 'error'
  time?: number
  /** 面向用户的展示路径（Android 保存位置，Web/Windows 为浏览器下载目录） */
  path?: string
  /** 可打开/分享的文件 Uri（仅 Android 原生下载产生，前端仅透传） */
  uri?: string
  /** 文件大小（字节，未知时为 0） */
  size?: number
  /** 失败原因 */
  error?: string
  /** 下载源地址（断点续传与「继续下载」需要） */
  url?: string
  /** 请求时使用的 Accept 头（Contents API 需 raw 媒体类型才能拿到字节） */
  accept?: string
  /** 发起下载的账号 id（继续下载时用来取 PAT） */
  accountId?: string
  /** 已下载字节数，续传时从这里接着拉 */
  loaded?: number
  /** 下载来源：Action 产物 / Release 资产 / 仓库文件 */
  source?: 'artifact' | 'release' | 'file' | 'other'
  /** 所属仓库 full_name */
  repo?: string
  /** 文件/分支/标签等引用 */
  ref?: string
  /** Action 构建运行 id */
  runId?: number
  /** Action 构建运行序号（列表里的 #123） */
  runNumber?: number
  /** Action 工作流名称 / 运行标题 */
  runTitle?: string
  /** Action 产物名称 */
  artifactName?: string
  /** Release 标签 */
  releaseTag?: string
  /** 仓库文件路径 */
  filePath?: string
}

/** 项目动态通知：有人收藏（Star）或 Fork 了我的仓库时记录一条 */
export interface RepoNotice {
  id: string
  type: 'star' | 'fork'
  /** 我的仓库 full_name */
  repo: string
  /** 触发者登录名；无法识别具体用户时为空（汇总通知） */
  actor?: string
  /** 触发者头像 */
  avatar?: string
  /** Fork 事件的目标仓库 full_name */
  target?: string
  /** 事件时间（毫秒） */
  time: number
  read: boolean
  /** 归属账号 id（便于跳转/清理） */
  accountId?: string
}

export interface BackupPayload {
  app: string
  version: number
  exportedAt: number
  includeCredentials: boolean
  salt?: string
  mkWrapped?: string
  accounts?: any[]
  repoMeta?: Record<string, unknown>
  /** 分支备注 / 创建时间本地记录 */
  branchMeta?: Record<string, unknown>
  settings?: Record<string, unknown>
  downloads?: DownloadRecord[]
  notices?: RepoNotice[]
  logs?: OpLog[]
  emailSettings?: EmailSettings
  /** GitHub 公共加速配置 */
  accelerator?: Record<string, unknown>
  lockConfig?: {
    data: Record<string, unknown>
    pinHash?: string
    pinSalt?: string
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_LOGS)) db.createObjectStore(STORE_LOGS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(STORE_DOWNLOADS)) db.createObjectStore(STORE_DOWNLOADS, { keyPath: 'id' })
      // v3：断点续传分片，key=下载记录id，value=Blob
      if (!db.objectStoreNames.contains(STORE_PARTS)) db.createObjectStore(STORE_PARTS)
      // v4：项目动态通知（收藏 / Fork）
      if (!db.objectStoreNames.contains(STORE_NOTICES)) db.createObjectStore(STORE_NOTICES, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function idbPut(store: string, value: unknown): Promise<void> {
  return openDb().then(
    db =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        tx.objectStore(store).put(value)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
  )
}

function idbGetAll<T>(store: string): Promise<T[]> {
  return openDb().then(
    db =>
      new Promise<T[]>((resolve, reject) => {
        const req = db.transaction(store, 'readonly').objectStore(store).getAll()
        req.onsuccess = () => resolve((req.result || []) as T[])
        req.onerror = () => reject(req.error)
      })
  )
}

function idbGet<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  return openDb().then(
    db =>
      new Promise<T | undefined>((resolve, reject) => {
        const req = db.transaction(store, 'readonly').objectStore(store).get(key)
        req.onsuccess = () => resolve(req.result as T | undefined)
        req.onerror = () => reject(req.error)
      })
  )
}

function idbClear(store: string): Promise<void> {
  return openDb().then(
    db =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        tx.objectStore(store).clear()
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
  )
}

/* ---------------- 操作日志 ---------------- */

export async function writeLog(entry: Omit<OpLog, 'id' | 'time' | 'level'> & { level?: OpLog['level'] }): Promise<void> {
  const log: OpLog = {
    module: entry.module,
    action: entry.action,
    detail: entry.detail,
    level: entry.level || 'info',
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    time: Date.now()
  }
  try {
    await idbPut(STORE_LOGS, log)
  } catch {
    /* IndexedDB不可用时忽略 */
  }
}

export async function queryLogs(): Promise<OpLog[]> {
  try {
    const all = await idbGetAll<OpLog>(STORE_LOGS)
    return all.sort((a, b) => b.time - a.time)
  } catch {
    return []
  }
}

/** 按保留天数清理过期日志 */
export async function purgeLogs(retentionDays: number): Promise<number> {
  try {
    const all = await idbGetAll<OpLog>(STORE_LOGS)
    const deadline = Date.now() - retentionDays * 24 * 3600 * 1000
    const expired = all.filter(l => l.time < deadline)
    if (expired.length === 0) return 0
    const db = await openDb()
    const tx = db.transaction(STORE_LOGS, 'readwrite')
    expired.forEach(l => tx.objectStore(STORE_LOGS).delete(l.id))
    await new Promise<void>(resolve => (tx.oncomplete = () => resolve()))
    return expired.length
  } catch {
    return 0
  }
}

export async function clearLogs(): Promise<void> {
  await idbClear(STORE_LOGS)
}

/* ---------------- 下载记录 ---------------- */

export async function saveDownload(task: DownloadRecord): Promise<void> {
  try {
    await idbPut(STORE_DOWNLOADS, { ...task, time: task.time || Date.now() })
  } catch {
    /* ignore */
  }
}

/** 下载途中节流刷新进度字段（percent/loaded/size），「我的下载」页据此实时画进度条 */
export async function updateDownloadProgress(id: string, loaded: number, total: number, percent: number): Promise<void> {
  try {
    const rec = await idbGet<DownloadRecord>(STORE_DOWNLOADS, id)
    if (!rec || rec.status !== 'downloading') return
    rec.loaded = loaded
    rec.percent = percent
    if (total && !rec.size) rec.size = total
    await idbPut(STORE_DOWNLOADS, rec)
  } catch {
    /* ignore */
  }
}

export async function listDownloads(): Promise<DownloadRecord[]> {
  try {
    const all = await idbGetAll<DownloadRecord>(STORE_DOWNLOADS)
    return all.sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, 50)
  } catch {
    return []
  }
}

export async function clearDownloads(): Promise<void> {
  await idbClear(STORE_DOWNLOADS)
  await clearParts()
}

/** 删除单条下载记录（同时丢掉它的续传分片） */
export async function removeDownload(id: string): Promise<void> {
  try {
    await openDb().then(
      db =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction([STORE_DOWNLOADS, STORE_PARTS], 'readwrite')
          tx.objectStore(STORE_DOWNLOADS).delete(id)
          tx.objectStore(STORE_PARTS).delete(id)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
    )
  } catch {
    /* ignore */
  }
}

/* ---------------- 项目动态通知 ---------------- */

const NOTICE_LIMIT = 200

export async function saveNotice(notice: RepoNotice): Promise<void> {
  try {
    await idbPut(STORE_NOTICES, notice)
  } catch {
    /* ignore */
  }
}

export async function saveNotices(list: RepoNotice[]): Promise<void> {
  if (!list.length) return
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NOTICES, 'readwrite')
      const store = tx.objectStore(STORE_NOTICES)
      for (const n of list) store.put(n)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* ignore */
  }
}

export async function listNotices(): Promise<RepoNotice[]> {
  try {
    const all = await idbGetAll<RepoNotice>(STORE_NOTICES)
    return all.sort((a, b) => b.time - a.time).slice(0, NOTICE_LIMIT)
  } catch {
    return []
  }
}

export async function markNoticeRead(id: string, read = true): Promise<void> {
  try {
    const rec = await idbGet<RepoNotice>(STORE_NOTICES, id)
    if (!rec || rec.read === read) return
    rec.read = read
    await idbPut(STORE_NOTICES, rec)
  } catch {
    /* ignore */
  }
}

export async function markAllNoticesRead(): Promise<void> {
  try {
    const all = await idbGetAll<RepoNotice>(STORE_NOTICES)
    const unread = all.filter(n => !n.read)
    if (!unread.length) return
    unread.forEach(n => (n.read = true))
    await saveNotices(unread)
  } catch {
    /* ignore */
  }
}

export async function removeNotice(id: string): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NOTICES, 'readwrite')
      tx.objectStore(STORE_NOTICES).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* ignore */
  }
}

export async function clearNotices(): Promise<void> {
  await idbClear(STORE_NOTICES)
}

/* ---------------- 下载分片（断点续传） ---------------- */

/** 暂存某次下载已拉到的字节，下次从该偏移继续 */
export async function saveDownloadPart(id: string, part: Blob): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PARTS, 'readwrite')
      tx.objectStore(STORE_PARTS).put(part, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* 分片过大或 IndexedDB 不可用时忽略，续传降级为从头下载 */
  }
}

/** 读取上次未完成的分片，没有则返回 null */
export async function loadDownloadPart(id: string): Promise<Blob | null> {
  try {
    const db = await openDb()
    const value = await new Promise<unknown>((resolve, reject) => {
      const req = db.transaction(STORE_PARTS, 'readonly').objectStore(STORE_PARTS).get(id)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    return value instanceof Blob ? value : null
  } catch {
    return null
  }
}

/** 丢弃分片（下载完成或用户放弃续传时调用） */
export async function removeDownloadPart(id: string): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PARTS, 'readwrite')
      tx.objectStore(STORE_PARTS).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* ignore */
  }
}

/** 清掉所有未完成分片（重置数据 / 放弃全部续传时使用） */
async function clearParts(): Promise<void> {
  await idbClear(STORE_PARTS)
}

/* ---------------- 备份 / 还原 ---------------- */

export async function createBackup(includeCredentials: boolean, pin?: string): Promise<BackupPayload> {
  const payload: BackupPayload = {
    app: 'GitGreen',
    version: 1,
    exportedAt: Date.now(),
    includeCredentials
  }
  const accounts = JSON.parse(localStorage.getItem('gitgreen_accounts') || '[]')
  if (includeCredentials) {
    const key = await crypto.exportKeyMaterial(pin)
    payload.salt = key.salt
    payload.mkWrapped = key.mkWrapped
    payload.accounts = accounts
  } else {
    payload.accounts = accounts.map((a: any) => {
      const { encryptedPat, ...rest } = a
      return rest
    })
  }
  payload.repoMeta = JSON.parse(localStorage.getItem('gitgreen_repo_meta') || '{}')
  payload.branchMeta = JSON.parse(localStorage.getItem('gitgreen_branch_meta') || '{}')
  payload.settings = JSON.parse(localStorage.getItem('gitgreen_settings') || '{}')
  payload.accelerator = { ...loadAcceleratorConfig() }
  if (includeCredentials) {
    payload.emailSettings = getEmailSettings()
    let lockData: Record<string, unknown> = {}
    try {
      lockData = JSON.parse(localStorage.getItem('gitgreen_lock') || '{}')
    } catch {
      lockData = {}
    }
    payload.lockConfig = {
      data: { ...lockData, harden: crypto.isHardened() },
      pinHash: localStorage.getItem('gitgreen_pin_hash') || '',
      pinSalt: crypto.getPinSalt()
    }
  }
  payload.downloads = await listDownloads()
  payload.notices = await listNotices()
  payload.logs = await queryLogs()
  return payload
}

export interface RestoreResult {
  accounts: number
  meta: number
  settings: number
  downloads: number
  notices: number
  logs: number
  email: number
  lock: number
  successAccounts: string[]
  failedAccounts: string[]
}

export async function restoreBackup(
  payload: BackupPayload,
  opts: { includeCredentials: boolean; overwriteLogs: boolean }
): Promise<RestoreResult> {
  if (payload.app !== 'GitGreen') throw new Error('不是有效的 GitGreen 备份文件')
  const result: RestoreResult = { accounts: 0, meta: 0, settings: 0, downloads: 0, notices: 0, logs: 0, email: 0, lock: 0, successAccounts: [], failedAccounts: [] }

  if (opts.includeCredentials && payload.salt && payload.mkWrapped) {
    await crypto.importKeyMaterial(payload.salt, payload.mkWrapped)
  }

  const list = JSON.parse(localStorage.getItem('gitgreen_accounts') || '[]')
  for (const acc of payload.accounts || []) {
    if (!acc?.id || !acc?.username) continue
    const exists = list.findIndex((a: any) => a.id === acc.id)
    if (exists >= 0 && !acc.encryptedPat) continue
    if (exists >= 0) list[exists] = { ...list[exists], ...acc }
    else list.push(acc)
    result.accounts++
    if (acc.encryptedPat) {
      try {
        await decryptPAT(acc.encryptedPat)
        result.successAccounts.push(acc.username)
      } catch {
        result.failedAccounts.push(acc.username)
      }
    }
  }
  localStorage.setItem('gitgreen_accounts', JSON.stringify(list))

  const meta = { ...(JSON.parse(localStorage.getItem('gitgreen_repo_meta') || '{}')), ...(payload.repoMeta || {}) }
  localStorage.setItem('gitgreen_repo_meta', JSON.stringify(meta))
  result.meta = Object.keys(payload.repoMeta || {}).length

  if (payload.branchMeta && Object.keys(payload.branchMeta).length > 0) {
    const branchMeta = { ...(JSON.parse(localStorage.getItem('gitgreen_branch_meta') || '{}')), ...payload.branchMeta }
    localStorage.setItem('gitgreen_branch_meta', JSON.stringify(branchMeta))
  }

  if (payload.settings && Object.keys(payload.settings).length > 0) {
    localStorage.setItem('gitgreen_settings', JSON.stringify(payload.settings))
    result.settings = 1
  }

  if (payload.accelerator && typeof payload.accelerator === 'object') {
    setAcceleratorConfig(payload.accelerator)
  }

  if (opts.includeCredentials && payload.emailSettings) {
    saveEmailSettings(payload.emailSettings)
    result.email = 1
  }

  if (opts.includeCredentials && payload.lockConfig && payload.lockConfig.data) {
    if (payload.lockConfig.pinSalt) crypto.importPinSalt(payload.lockConfig.pinSalt)
    const lock = { ...payload.lockConfig.data, harden: crypto.isHardened() }
    localStorage.setItem('gitgreen_lock', JSON.stringify(lock))
    if (payload.lockConfig.pinHash) localStorage.setItem('gitgreen_pin_hash', payload.lockConfig.pinHash)
    result.lock = 1
  }

  for (const d of payload.downloads || []) {
    await saveDownload(d)
    result.downloads++
  }

  if (payload.notices?.length) {
    await saveNotices(payload.notices)
    result.notices = payload.notices.length
  }

  if (opts.overwriteLogs) await clearLogs()
  for (const l of payload.logs || []) {
    await idbPut(STORE_LOGS, l)
    result.logs++
  }
  return result
}

/* ---------------- 危险操作 ---------------- */

/** 重置资源数据：清除仓库缓存、收藏分组、下载记录与日志，保留账号与设置 */
export async function clearAllExceptAccounts(): Promise<void> {
  localStorage.removeItem('gitgreen_repo_meta')
  localStorage.removeItem('gitgreen_branch_meta')
  localStorage.removeItem('gitgreen_repo_watch')
  await clearDownloads()
  await clearNotices()
  await clearLogs()
}

/** 清空全部本地数据 */
export async function wipeAllData(): Promise<void> {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && (k.startsWith('gitgreen_') || k === 'themeMode')) keys.push(k)
  }
  keys.forEach(k => localStorage.removeItem(k))
  crypto.purgeAllKeyMaterial()
  try {
    indexedDB.deleteDatabase(DB_NAME)
  } catch {
    /* ignore */
  }
}
