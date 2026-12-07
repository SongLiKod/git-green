import service, { auth, type ApiResult } from './request'

export interface GitHubRepo {
  id: number
  name: string
  full_name: string
  owner: { login: string; avatar_url?: string }
  description: string | null
  language: string | null
  stargazers_count: number
  forks_count: number
  private: boolean
  fork: boolean
  archived: boolean
  default_branch: string
  has_issues: boolean
  has_wiki: boolean
  has_discussions: boolean
  homepage: string | null
  updated_at: string
  created_at?: string
  pushed_at?: string
  html_url?: string
  clone_url: string
  /** 网络内 fork 总数 */
  network_count?: number
  /** 仅当本仓库是 fork 时存在：直接上游（被 fork 的那个仓库） */
  parent?: Pick<GitHubRepo, 'id' | 'name' | 'full_name' | 'owner' | 'private' | 'default_branch' | 'fork'>
  /** 仅当本仓库是 fork 时存在：网络源头仓库 */
  source?: Pick<GitHubRepo, 'id' | 'name' | 'full_name' | 'owner' | 'private' | 'default_branch' | 'fork'>
}

/** GitHub 全站仓库搜索结果（/search/repositories） */
export interface RepoSearchResponse {
  total_count: number
  incomplete_results: boolean
  items: GitHubRepo[]
}

/** 搜索排序：相关度（默认）/ Stars / 更新时间 */
export type RepoSearchSort = 'bestmatch' | 'stars' | 'forks' | 'updated'

export interface CreateRepoPayload {
  name: string
  description?: string
  private?: boolean
  homepage?: string
}

export interface RepoBasicPayload {
  name?: string
  description?: string
  homepage?: string | null
}

export interface RepoFeaturePayload {
  archived?: boolean
  has_issues?: boolean
  has_wiki?: boolean
  has_discussions?: boolean
  default_branch?: string
}

export interface Collaborator {
  login: string
  id: number
  avatar_url: string
  permissions?: Record<string, boolean>
  role_name?: string
}

/** 获取账号仓库列表（含协作/组织仓库，分页拉取） */
export async function getUserRepos(token: string): Promise<ApiResult<GitHubRepo[]>> {
  const all: GitHubRepo[] = []
  let page = 1
  for (;;) {
    const res = (await service.get(
      `/user/repos?per_page=100&page=${page}&affiliation=owner,collaborator,organization_member`,
      { headers: auth(token) }
    )) as unknown as ApiResult<GitHubRepo[]>
    if (res.code !== 200 || !res.data) return res
    all.push(...res.data)
    if (res.data.length < 100) break
    page++
  }
  return { code: 200, msg: 'success', data: all }
}

/**
 * 获取当前账号拥有的仓库（仅 affiliation=owner，按更新时间倒序）。
 * 用于 Fork/Star 动态通知：先拿计数快照，只有计数变化时才进一步拉取触发者。
 */
export async function getOwnedRepos(token: string, maxPages = 3): Promise<ApiResult<GitHubRepo[]>> {
  const all: GitHubRepo[] = []
  for (let page = 1; page <= maxPages; page++) {
    const res = (await service.get(
      `/user/repos?affiliation=owner&sort=updated&direction=desc&per_page=100&page=${page}`,
      { headers: auth(token) }
    )) as unknown as ApiResult<GitHubRepo[]>
    if (res.code !== 200 || !res.data) return res
    all.push(...res.data)
    if (res.data.length < 100) break
  }
  return { code: 200, msg: 'success', data: all }
}

/**
 * GitHub 全站仓库模糊搜索（/search/repositories）：
 * 关键词支持名称/描述/README 等自由匹配（GitHub 侧自动模糊匹配），
 * 不传 token 时为匿名搜索（限流更严格，10 次/分钟）。
 */
export function searchRepos(
  query: string,
  opts: { token?: string; page?: number; perPage?: number; sort?: RepoSearchSort } = {}
): Promise<ApiResult<RepoSearchResponse>> {
  const { token, page = 1, perPage = 20, sort = 'bestmatch' } = opts
  const params = [`q=${encodeURIComponent(query.trim())}`, `page=${page}`, `per_page=${perPage}`]
  if (sort && sort !== 'bestmatch') params.push(`sort=${sort}`, 'order=desc')
  const config = token ? { headers: auth(token) } : {}
  return service.get(`/search/repositories?${params.join('&')}`, config) as unknown as Promise<
    ApiResult<RepoSearchResponse>
  >
}

/** 新建远程仓库 */
export function createRepo(token: string, payload: CreateRepoPayload): Promise<ApiResult<GitHubRepo>> {
  return service.post('/user/repos', payload, { headers: auth(token) }) as unknown as Promise<ApiResult<GitHubRepo>>
}

/** 删除远程仓库 */
export function deleteRepo(token: string, owner: string, repo: string): Promise<ApiResult> {
  return service.delete(`/repos/${owner}/${repo}`, { headers: auth(token) }) as unknown as Promise<ApiResult>
}

/** 获取仓库完整配置 */
export function getRepoSetting(token: string, owner: string, repo: string): Promise<ApiResult<GitHubRepo>> {
  return service.get(`/repos/${owner}/${repo}`, { headers: auth(token) }) as unknown as Promise<ApiResult<GitHubRepo>>
}

/** 修改仓库信息（名称、描述、主页链接） */
export function updateRepoBasic(
  token: string,
  owner: string,
  repo: string,
  payload: RepoBasicPayload
): Promise<ApiResult<GitHubRepo>> {
  return service.patch(`/repos/${owner}/${repo}`, payload, { headers: auth(token) }) as unknown as Promise<
    ApiResult<GitHubRepo>
  >
}

/** 公开/私有权限切换 */
export function updateRepoVisibility(
  token: string,
  owner: string,
  repo: string,
  isPrivate: boolean
): Promise<ApiResult<GitHubRepo>> {
  return service.patch(`/repos/${owner}/${repo}`, { private: isPrivate }, { headers: auth(token) }) as unknown as Promise<
    ApiResult<GitHubRepo>
  >
}

/** 功能开关：归档/取消归档、Issues、Wiki、Discussions、默认分支 */
export function updateRepoFeatures(
  token: string,
  owner: string,
  repo: string,
  payload: RepoFeaturePayload
): Promise<ApiResult<GitHubRepo>> {
  return service.patch(`/repos/${owner}/${repo}`, payload, { headers: auth(token) }) as unknown as Promise<
    ApiResult<GitHubRepo>
  >
}

/** 协作者列表 */
export function getCollaborators(token: string, owner: string, repo: string): Promise<ApiResult<Collaborator[]>> {
  return service.get(`/repos/${owner}/${repo}/collaborators?per_page=100`, {
    headers: auth(token)
  }) as unknown as Promise<ApiResult<Collaborator[]>>
}

/** 添加协作者并配置权限 */
export function addCollaborator(
  token: string,
  owner: string,
  repo: string,
  username: string,
  permission: 'pull' | 'push' | 'admin' | 'maintain' | 'triage'
): Promise<ApiResult> {
  return service.put(`/repos/${owner}/${repo}/collaborators/${encodeURIComponent(username)}`, { permission }, {
    headers: auth(token)
  }) as unknown as Promise<ApiResult>
}

/** 删除协作者 */
export function removeCollaborator(token: string, owner: string, repo: string, username: string): Promise<ApiResult> {
  return service.delete(`/repos/${owner}/${repo}/collaborators/${encodeURIComponent(username)}`, {
    headers: auth(token)
  }) as unknown as Promise<ApiResult>
}
