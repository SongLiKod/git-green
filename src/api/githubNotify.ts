import service, { auth, type ApiResult } from './request'

/** 收藏者（stargazers 接口在 star+json 媒体类型下返回 starred_at） */
export interface RepoStargazer {
  starred_at: string
  user: {
    login: string
    avatar_url?: string
  }
}

/**
 * 分页获取仓库收藏者。
 * GitHub 的 stargazers 按收藏时间顺序返回，动态通知只需要最后一页（最近收藏的人）。
 */
export function listStargazers(
  token: string,
  owner: string,
  repo: string,
  page = 1,
  perPage = 100
): Promise<ApiResult<RepoStargazer[]>> {
  return service.get(`/repos/${owner}/${repo}/stargazers?per_page=${perPage}&page=${page}`, {
    headers: {
      ...auth(token),
      // 带上 starred_at，用于判断哪些是上次检查之后新增的收藏
      Accept: 'application/vnd.github.star+json'
    }
  }) as unknown as Promise<ApiResult<RepoStargazer[]>>
}
