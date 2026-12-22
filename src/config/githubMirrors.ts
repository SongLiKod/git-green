/**
 * GitHub 公共加速镜像候选清单。
 *
 * 说明：
 * - 公共镜像均为第三方服务，生命周期与可用性不可控，仅作为加速候选；
 * - 实际使用前建议在「设置 → GitHub 公共加速」中逐个点击「测试线路」；
 * - 列表支持用户手动填写自定义镜像前缀，便于镜像失效时自行替换。
 */
export interface GitHubMirrorPreset {
  id: string
  name: string
  /** 镜像前缀，需以 / 结尾，最终拼接为 prefix + 原始 GitHub URL */
  prefix: string
  description: string
}

export const GITHUB_MIRROR_PRESETS: GitHubMirrorPreset[] = [
  {
    id: 'ghproxy-net',
    name: 'ghproxy.net',
    prefix: 'https://ghproxy.net/',
    description: '公共 GitHub 加速线路，支持常见 Release / Raw / Git 克隆地址'
  },
  {
    id: 'gh-proxy-com',
    name: 'gh-proxy.com',
    prefix: 'https://gh-proxy.com/',
    description: '公共 GitHub 加速线路，节点可用性可能随网络环境变化'
  },
  {
    id: 'ghfast-top',
    name: 'ghfast.top',
    prefix: 'https://ghfast.top/',
    description: '公共 GitHub 加速线路，节点可用性可能随网络环境变化'
  },
  {
    id: 'github-moeyy',
    name: 'github.moeyy.xyz',
    prefix: 'https://github.moeyy.xyz/',
    description: '公共 GitHub 加速线路，节点可用性可能随网络环境变化'
  },
  {
    id: 'mirror-ghproxy',
    name: 'mirror.ghproxy.com',
    prefix: 'https://mirror.ghproxy.com/',
    description: '公共 GitHub 加速候选线路，需以实际测试结果为准'
  }
]

export const CUSTOM_MIRROR_ID = 'custom'

export interface GitHubMirrorCandidate {
  name: string
  prefix: string
}

/**
 * 「查找可用代理」内置候选池。
 * 这些是社区公开的 GitHub 前缀型加速服务，点击查找时会逐个做真实探测；
 * 只把通过探测的候选加入自定义镜像，避免把失效节点写进配置。
 */
export const PUBLIC_MIRROR_DISCOVERY_CANDIDATES: GitHubMirrorCandidate[] = [
  { name: 'GH-Proxy Org', prefix: 'https://gh-proxy.org/' },
  { name: 'GH-Proxy V4', prefix: 'https://v4.gh-proxy.org/' },
  { name: 'GH-Proxy CDN', prefix: 'https://cdn.gh-proxy.org/' },
  { name: 'GH-Proxy EdgeOne', prefix: 'https://edgeone.gh-proxy.org/' },
  { name: 'GH-Proxy HK', prefix: 'https://hk.gh-proxy.org/' },
  { name: 'GH-Proxy V6', prefix: 'https://v6.gh-proxy.org/' },
  { name: 'TVV', prefix: 'https://tvv.tw/' },
  { name: 'Noki', prefix: 'https://gh.noki.icu/' },
  { name: 'Noki EU', prefix: 'https://gh.noki.eu.org/' },
  { name: 'GHProxy VIP', prefix: 'https://ghproxy.vip/' },
  { name: 'KeleYaa', prefix: 'https://ghp.keleyaa.com/' },
  { name: 'FastGit CC', prefix: 'https://fastgit.cc/' },
  { name: 'Imciel', prefix: 'https://ghproxy.imciel.com/' },
  { name: 'Ednovas', prefix: 'https://github.ednovas.xyz/' },
  { name: 'Monlor', prefix: 'https://gh.monlor.com/' },
  { name: '404Cafe', prefix: 'https://gh.404cafe.fun/' },
  { name: 'Sixyin', prefix: 'https://gh.sixyin.com/' },
  { name: 'Glowp', prefix: 'https://hub.glowp.xyz/' },
  { name: 'Blfrp', prefix: 'https://g.blfrp.cn/' },
  { name: 'Wget.la', prefix: 'https://wget.la/' },
  { name: 'Chjina', prefix: 'https://gh.chjina.com/' },
  { name: 'Catmak', prefix: 'https://gh.catmak.name/' },
  { name: 'GitHubProxy CC', prefix: 'https://githubproxy.cc/' },
  { name: 'GitHub 880824', prefix: 'https://github.880824.xyz/' },
  { name: 'GitWarp', prefix: 'https://proxy.gitwarp.top/' },
  { name: 'Ddayh Hub', prefix: 'https://hub.ddayh.com/' },
  { name: 'GH 198962', prefix: 'https://gh.198962.xyz/' },
  { name: 'GitMirror Proxy', prefix: 'https://proxy.gitmirror.com/' }
]
