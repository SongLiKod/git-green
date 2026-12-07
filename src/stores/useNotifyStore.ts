import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ElNotification } from 'element-plus'
import { decryptPAT, isMasterKeyReady } from '@/utils/crypto'
import { useAccountStore } from './useAccountStore'
import { getOwnedRepos } from '@/api/githubRepo'
import type { GitHubRepo } from '@/api/githubRepo'
import { listForks } from '@/api/githubFork'
import { listStargazers } from '@/api/githubNotify'
import {
  listNotices,
  saveNotices,
  markNoticeRead as dbMarkNoticeRead,
  markAllNoticesRead as dbMarkAllNoticesRead,
  clearNotices
} from '@/utils/db'
import type { RepoNotice } from '@/utils/db'

/**
 * 项目动态通知（Fork / 收藏）。
 *
 * 纯前端实现：GitHub 没有「我的仓库被 Star / Fork」的推送接口，因此这里定期
 * 拉取自己拥有的仓库列表，先比较 stars/forks 计数；只有计数增加时才进一步拉取
 * 收藏者 / Fork 列表定位触发者，尽量减少 API 调用。
 *
 * 首次检查只建立基线，不会把历史 Star/Fork 当成新通知；基线保存在 localStorage，
 * 通知内容保存在 IndexedDB，三端（Web / Windows / Android）共用同一套逻辑。
 */

const WATCH_KEY = 'gitgreen_repo_watch'
/** 计数增加但无法定位到具体用户时，也发一条汇总通知（避免漏报） */
const MAX_KNOWN = 200
/** 允许的检查时间重叠，防止两次轮询之间的边界事件丢失 */
const OVERLAP_MS = 5 * 60 * 1000

interface RepoWatch {
  stars: number
  forks: number
  checkedAt: number
  starLogins: string[]
  forkNames: string[]
}

type WatchMap = Record<string, RepoWatch>

function loadWatch(): WatchMap {
  try {
    const raw = JSON.parse(localStorage.getItem(WATCH_KEY) || '{}')
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

function persistWatch(map: WatchMap) {
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

function watchKey(accountId: string, fullName: string): string {
  return `${accountId}|${fullName}`
}

function safeTime(value?: string | null): number {
  const t = value ? Date.parse(value) : NaN
  return Number.isFinite(t) ? t : Date.now()
}

function uniquePush(target: RepoNotice[], item: RepoNotice) {
  if (!target.some(n => n.id === item.id)) target.push(item)
}

function systemNotify(title: string, body: string) {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      new Notification(title, { body })
    }
  } catch {
    /* 部分 WebView 不支持系统通知时静默降级为应用内通知 */
  }
}

export const useNotifyStore = defineStore('notify', () => {
  const accountStore = useAccountStore()

  const notices = ref<RepoNotice[]>([])
  const checking = ref(false)
  const lastCheckedAt = ref(0)
  let watchMap: WatchMap = loadWatch()
  let pollTimer = 0
  let firstTimer = 0
  let pollMinutes = 10
  let visibilityBound = false

  const unreadCount = computed(() => notices.value.filter(n => !n.read).length)

  async function load() {
    notices.value = await listNotices()
  }

  /** 找出上次检查后新增的收藏者（最后一页即最近收藏的人） */
  async function collectStars(
    pat: string,
    accountId: string,
    repo: GitHubRepo,
    prev: RepoWatch
  ): Promise<{ items: RepoNotice[]; starLogins: string[]; found: number; remaining: number } | null> {
    const page = Math.max(1, Math.ceil(repo.stargazers_count / 100))
    const res = await listStargazers(pat, repo.owner.login, repo.name, page)
    if (res.code !== 200 || !res.data) return null
    const known = new Set(prev.starLogins || [])
    const cutoff = (prev.checkedAt || 0) - OVERLAP_MS
    const items: RepoNotice[] = []
    const seen = new Set<string>()
    for (const s of res.data) {
      const login = s.user?.login
      if (!login || known.has(login) || seen.has(login)) continue
      const time = safeTime(s.starred_at)
      if (time < cutoff) continue
      seen.add(login)
      items.push({
        id: `star|${repo.full_name}|${login}|${time}`,
        type: 'star',
        repo: repo.full_name,
        actor: login,
        avatar: s.user.avatar_url,
        time,
        read: false,
        accountId
      })
    }
    const starLogins = Array.from(new Set([...known, ...res.data.map(s => s.user?.login || '').filter(Boolean)])).slice(-MAX_KNOWN)
    const found = items.length
    const remaining = Math.max(0, repo.stargazers_count - prev.stars - found)
    return { items, starLogins, found, remaining }
  }

  /** 找出上次检查后新增的 Fork（sort=newest 只取第一页足够） */
  async function collectForks(
    pat: string,
    accountId: string,
    repo: GitHubRepo,
    prev: RepoWatch
  ): Promise<{ items: RepoNotice[]; forkNames: string[]; found: number; remaining: number } | null> {
    const res = await listForks(pat, repo.owner.login, repo.name, 'newest', 1, 100)
    if (res.code !== 200 || !res.data) return null
    const known = new Set(prev.forkNames || [])
    const cutoff = (prev.checkedAt || 0) - OVERLAP_MS
    const items: RepoNotice[] = []
    const seen = new Set<string>()
    for (const f of res.data) {
      if (!f.full_name || known.has(f.full_name) || seen.has(f.full_name)) continue
      const time = safeTime(f.created_at)
      if (time < cutoff) continue
      seen.add(f.full_name)
      items.push({
        id: `fork|${repo.full_name}|${f.full_name}|${time}`,
        type: 'fork',
        repo: repo.full_name,
        actor: f.owner?.login,
        avatar: f.owner?.avatar_url,
        target: f.full_name,
        time,
        read: false,
        accountId
      })
    }
    const forkNames = Array.from(new Set([...known, ...res.data.map(f => f.full_name).filter(Boolean)])).slice(-MAX_KNOWN)
    const found = items.length
    const remaining = Math.max(0, repo.forks_count - prev.forks - found)
    return { items, forkNames, found, remaining }
  }

  /**
   * 立即检查所有账号的项目动态。
   * @param silent 为 true 时不弹应用内提示（手动刷新/初始化时可静默）
   * @returns 本次新增通知数量
   */
  async function checkNow(silent = false): Promise<number> {
    if (checking.value || accountStore.accounts.length === 0) return 0
    // 应用锁定/未解锁时无法解密 PAT，跳过本轮，避免后台反复弹解密错误
    if (!isMasterKeyReady()) return 0
    checking.value = true
    const collected: RepoNotice[] = []
    try {
      for (const acc of accountStore.accounts) {
        if (acc.status === 'invalid') continue
        // 后台轮询静默解密：失败只跳过该账号，不弹错误提示
        let pat = ''
        try {
          pat = await decryptPAT(acc.encryptedPat)
        } catch {
          continue
        }
        if (!pat) continue
        const res = await getOwnedRepos(pat)
        if (res.code !== 200 || !res.data) continue
        for (const repo of res.data) {
          // 只监控当前账号自己拥有的仓库
          if (repo.owner?.login?.toLowerCase() !== acc.username.toLowerCase()) continue
          const key = watchKey(acc.id, repo.full_name)
          const prev = watchMap[key]
          const now = Date.now()
          if (!prev) {
            watchMap[key] = {
              stars: repo.stargazers_count,
              forks: repo.forks_count,
              checkedAt: now,
              starLogins: [],
              forkNames: []
            }
            continue
          }

          const next: RepoWatch = { ...prev, checkedAt: now }
          if (repo.stargazers_count > prev.stars) {
            const stars = await collectStars(pat, acc.id, repo, prev)
            if (stars) {
              stars.items.forEach(n => uniquePush(collected, n))
              if (stars.remaining > 0) {
                uniquePush(collected, {
                  id: `star|${repo.full_name}|summary|${now}`,
                  type: 'star',
                  repo: repo.full_name,
                  time: now,
                  read: false,
                  accountId: acc.id
                })
              }
              next.stars = repo.stargazers_count
              next.starLogins = stars.starLogins
            }
          } else {
            next.stars = repo.stargazers_count
          }

          if (repo.forks_count > prev.forks) {
            const forks = await collectForks(pat, acc.id, repo, prev)
            if (forks) {
              forks.items.forEach(n => uniquePush(collected, n))
              if (forks.remaining > 0) {
                uniquePush(collected, {
                  id: `fork|${repo.full_name}|summary|${now}`,
                  type: 'fork',
                  repo: repo.full_name,
                  time: now,
                  read: false,
                  accountId: acc.id
                })
              }
              next.forks = repo.forks_count
              next.forkNames = forks.forkNames
            }
          } else {
            next.forks = repo.forks_count
          }
          watchMap[key] = next
        }
      }
      persistWatch(watchMap)
      lastCheckedAt.value = Date.now()

      if (collected.length) {
        const existing = new Set(notices.value.map(n => n.id))
        const fresh = collected.filter(n => !existing.has(n.id)).slice(0, 50)
        if (fresh.length) {
          await saveNotices(fresh)
          await load()
          if (!silent) announce(fresh)
          return fresh.length
        }
      }
      return 0
    } finally {
      checking.value = false
    }
  }

  function announce(items: RepoNotice[]) {
    const starCount = items.filter(n => n.type === 'star').length
    const forkCount = items.filter(n => n.type === 'fork').length
    const parts: string[] = []
    if (starCount) parts.push(`${starCount} 个收藏`)
    if (forkCount) parts.push(`${forkCount} 个 Fork`)
    const repos = Array.from(new Set(items.map(n => n.repo))).slice(0, 3).join('、')
    const message = `${repos}${items.length > 1 ? ' 等仓库' : ''}新增 ${parts.join('、')}`
    ElNotification({
      title: '项目有新动态',
      message,
      type: 'success',
      duration: 6000,
      position: 'top-right'
    })
    systemNotify('GitGreen 项目动态', message)
  }

  async function markRead(id: string) {
    const n = notices.value.find(x => x.id === id)
    if (!n || n.read) return
    n.read = true
    await dbMarkNoticeRead(id, true)
  }

  async function markAllRead() {
    notices.value.forEach(n => (n.read = true))
    await dbMarkAllNoticesRead()
  }

  async function clearAll() {
    notices.value = []
    await clearNotices()
  }

  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer)
    if (firstTimer) window.clearTimeout(firstTimer)
    pollTimer = 0
    firstTimer = 0
  }

  /** 启动定时检查；minutes<=0 表示关闭 */
  function startPolling(minutes = 10) {
    stopPolling()
    pollMinutes = minutes
    if (minutes <= 0) return
    // 启动后稍等片刻再检查，避免和首屏仓库/账号请求争抢并发
    firstTimer = window.setTimeout(() => void checkNow(true), 8000)
    pollTimer = window.setInterval(() => void checkNow(), minutes * 60 * 1000)
    if (!visibilityBound) {
      visibilityBound = true
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return
        if (pollMinutes <= 0) return
        if (Date.now() - lastCheckedAt.value < (pollMinutes * 60 * 1000) / 2) return
        void checkNow(true)
      })
    }
  }

  /** 用户主动点击铃铛时请求系统通知权限（仅 Web/Electron 支持；失败静默） */
  function requestSystemPermission() {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission()
      }
    } catch {
      /* ignore */
    }
  }

  return {
    notices,
    unreadCount,
    checking,
    lastCheckedAt,
    load,
    checkNow,
    markRead,
    markAllRead,
    clearAll,
    startPolling,
    stopPolling,
    requestSystemPermission
  }
})
