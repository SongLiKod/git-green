/**
 * 分支本地补充信息：备注 + 创建时间。
 *
 * GitHub REST API 不返回分支创建时间，也没有分支备注字段，因此这里在本地按
 * 「仓库 full_name + 分支名」记录：
 * - 通过本工具创建的分支：创建时立即写入准确时间；
 * - 其它分支：首次同步到本地时记为创建时间（之后不再变化）；
 * - 备注：纯本地数据，不写回 GitHub。
 *
 * 数据仅保存在本机 localStorage，随备份/还原一起迁移（见 utils/db.ts）。
 */
export interface BranchMeta {
  /** 创建时间（毫秒时间戳，首次同步或本工具创建时记录） */
  createdAt: number
  /** 本地备注 */
  note: string
  /** 最后修改时间 */
  updatedAt: number
}

export type BranchMetaMap = Record<string, BranchMeta>

const KEY = 'gitgreen_branch_meta'

export function branchMetaKey(repoFullName: string, branch: string): string {
  return `${repoFullName}#${branch}`
}

export function loadBranchMeta(): BranchMetaMap {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

function persist(map: BranchMetaMap) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

/**
 * 为当前仓库补齐未见过的分支记录，返回该仓库的分支元数据表。
 * @param defaultBranch 默认分支（可优先使用仓库创建时间作为兜底）
 * @param defaultBranchCreatedAt 仓库创建时间（毫秒）
 */
export function ensureBranchMeta(
  repoFullName: string,
  branchNames: string[],
  defaultBranch = '',
  defaultBranchCreatedAt = 0
): BranchMetaMap {
  const all = loadBranchMeta()
  const now = Date.now()
  let changed = false
  for (const name of branchNames) {
    const key = branchMetaKey(repoFullName, name)
    if (all[key]) continue
    const createdAt =
      name === defaultBranch && defaultBranchCreatedAt > 0 ? defaultBranchCreatedAt : now
    all[key] = { createdAt, note: '', updatedAt: now }
    changed = true
  }
  if (changed) persist(all)
  return all
}

export function getBranchMeta(repoFullName: string, branch: string): BranchMeta {
  const all = loadBranchMeta()
  return all[branchMetaKey(repoFullName, branch)] || { createdAt: 0, note: '', updatedAt: 0 }
}

export function setBranchCreatedAt(repoFullName: string, branch: string, createdAt: number): void {
  const all = loadBranchMeta()
  const key = branchMetaKey(repoFullName, branch)
  all[key] = { ...(all[key] || { note: '', updatedAt: 0 }), createdAt, updatedAt: Date.now() }
  persist(all)
}

export function setBranchNote(repoFullName: string, branch: string, note: string): void {
  const all = loadBranchMeta()
  const key = branchMetaKey(repoFullName, branch)
  const prev = all[key] || { createdAt: Date.now(), note: '' }
  all[key] = { ...prev, note: note.trim(), updatedAt: Date.now() }
  persist(all)
}

/** 重命名分支时同步迁移备注与创建时间 */
export function renameBranchMeta(repoFullName: string, oldBranch: string, newBranch: string): void {
  const all = loadBranchMeta()
  const oldKey = branchMetaKey(repoFullName, oldBranch)
  const newKey = branchMetaKey(repoFullName, newBranch)
  if (all[oldKey]) {
    all[newKey] = { ...all[oldKey], updatedAt: Date.now() }
    delete all[oldKey]
    persist(all)
  }
}

/** 删除分支时清理本地备注 */
export function removeBranchMeta(repoFullName: string, branch: string): void {
  const all = loadBranchMeta()
  const key = branchMetaKey(repoFullName, branch)
  if (!all[key]) return
  delete all[key]
  persist(all)
}

/** 删除仓库时清理该仓库全部分支备注 */
export function removeRepoBranchMeta(repoFullName: string): void {
  const all = loadBranchMeta()
  const prefix = `${repoFullName}#`
  const next: BranchMetaMap = {}
  let changed = false
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith(prefix)) changed = true
    else next[k] = v
  }
  if (changed) persist(next)
}
