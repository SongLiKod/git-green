# GitGreen

纯前端三端（Web / Windows Electron / Android WebView）多 GitHub 账号一站式管理工具。
所有 GitHub PAT 凭证仅在本机加密存储，不经过任何自建后端服务器。

---

## 一、三端形态

| 端 | 载体 | 能力 |
| --- | --- | --- |
| Web 网页端 | 浏览器（hash 路由） | 全部远程 GitHub 管理能力，窄屏（≤768px）自动切换移动形态 UI |
| Windows 客户端 | Electron | 在 Web 能力之上，通过 NodeJS 子进程额外提供**本地 Git 能力**（`git:exec`）与系统文件对话框（保存/打开/目录选择） |
| Android 客户端 | WebView（原生壳） | 复用同一套前端代码；下载由原生流式下载接管（App 内实时进度、完成后保存到系统下载目录），支持系统分享键 |

平台识别逻辑见 `src/utils/platform.ts`：
- `window.electronAPI` 存在 → Windows 客户端
- `window.AndroidBridge` 或 UA 含 `android` → Android 客户端
- 否则 → Web 端

移动形态 UI（Vant）判定：Android 客户端 **或** 屏幕宽度 ≤768px；桌面形态 UI（Element Plus）用于其余情况。

### 断点续传

下载（Release 资产 / 单文件 / Action Artifact）统一走 `src/utils/downloader.ts` 的 `executeDownload`，新任务与「继续下载」共用同一段逻辑：

| 端 | 实现 | 中断后能否接着下 |
| --- | --- | --- |
| Android 客户端 | 原生 `MainActivity.streamDownload` 按「下载地址+文件名」定位 `cacheDir/dl_<key>.tmp`，请求带 `Range`，服务端 `206` 追加写、`200` 覆盖重下、`416` 丢弃分片重下 | ✅ 跨任务、跨重启（成功或用户主动取消才清理分片；7 天未完成的分片自动清理） |
| Windows 客户端 | `electron/main.cjs` 给 `api.github.com` 补 `Access-Control-Allow-Origin` 与预检 `Range` 白名单 → 前端 `api/resumable.ts` 用 `fetch` 分片拉取，分片暂存 IndexedDB `parts` store | ✅ 跨任务、跨重启 |
| Web 开发环境 | vite 同源代理 `/gh-download`，不触发预检 | ✅ |
| Web 生产环境 | GitHub 的 CORS 预检 `Access-Control-Allow-Headers` 白名单**不含 `Range`**（浏览器直接发会被预检拦掉），降级为整包下载 | ❌ 自动降级，仍保留进度、失败可一键重下 |

下载记录（`DownloadRecord`）持久化 `url / accept / accountId / loaded`，因此 `/release`、`/download` 两个页面对中断的记录都会给出「继续下载 / 重新下载」按钮；`utils/db.ts` v3 新增 `parts` 分片 store，`clearDownloads` 会一并清理。

进度与完整性：`resumable.ts` 用 `Content-Range` 解析总长，已知总长却提前 EOF 一律按「下载中断」处理并回传分片，避免把半成品当完整文件落盘。

> 实测（GitHub REST API）：服务端完全支持 `Range`（`accept-ranges: bytes`、`206`、`416`、`Content-Range: bytes a-b/total`），且重定向到签名地址后 `Range` 依然生效；但**预检允许列表不含 `Range`**，`Accept: application/octet-stream` 的二进制响应也**不带 `Access-Control-Allow-Origin`**。前者只在 Electron 主进程补白名单即可，后者 Windows 端由 `onHeadersReceived` 一并补 `ACAO: *`；Web 生产端没有可注入的地方，故按上表降级。

## 二、功能清单

| 路由 | 页面 | 主要功能 |
| --- | --- | --- |
| `/dashboard` | 仪表盘 | 当前账号/仓库概览、数据统计（含**我的 Fork 数**，可点进 `/forks`）、快捷入口；顶栏**项目动态通知铃铛**（有人收藏 / Fork 我的仓库时提醒，桌面抽屉 / 移动弹层） |
| `/account` | 账号管理 | 多账号常驻：添加（PAT 校验→本地加密）、编辑备注/标签/分组/SSH主机、更新 PAT、状态检测（正常/过期/失效）、删除、**导入/导出加密配置备份**、SSH 公钥管理 |
| `/repo` | 仓库列表 | 按账号树展开仓库、置顶/收藏/自定义分组、跨账号全局搜索、**「只看我创建」过滤（隐藏从其它仓库 Fork/克隆过来的仓库）**、**「搜GitHub」全站模糊搜索（相关度/Stars/更新时间排序 + 分页，结果不入列：「进入查看」仅以预览态打开功能页，点「加入外部」才写入外部列表，每条结果自带 Fork）**、新建/删除远程仓库、**Fork 按钮（选目标账号/改名/组织/仅默认分支）**、Fork 标签与「源自 xxx」、Forks 计数可点进入 Fork 管理 |
| `/repo-setting` | 仓库设置 | 基本信息、可见性、功能开关、协作者管理、**Fork 与上游卡片（派生关系、与上游差异检查、同步上游、与上游比较、向上游提 PR、Fork 到我的账号）** |
| `/forks` | Fork 管理 | 当前仓库的 Fork 网络列表（排序：最新/最早/Star/Watch）、Fork 标签（我的/公开私有）、接入或进入、克隆（HTTPS/SSH + 二维码）、复制、删除自己账号下的 Fork（二次确认 + 写日志）、分页加载更多 |
| `/branch` | 分支管理 | 分支增删改、**创建时间与本地备注（桌面表格 / 移动卡片均可编辑，随备份迁移）**、分支差异对比（文件级 diff + 提交记录，**支持跨仓库比较：base/head 各自选仓库与分支，可比上游与任意 fork**）、分支保护规则 |
| `/commits` | 提交历史 | 提交列表、改动文件 diff、检索 |
| `/action` | Action 流水线 | workflows、运行记录（含分支列、**标题/描述过长时点击标题或「完整描述」查看全文/复制**）、**执行进度（Job/步骤级：当前执行到哪一步、每步耗时、进度条，3 秒实时轮询；列表内联进度条与当前步骤）**、日志顶部实时显示当前步骤、手动触发（解析 workflow inputs）、取消/重跑/日志下载、仓库 Variables/Secrets 管理（RSA 公钥加密写入）、产物与 Check 状态 |
| `/release` | Release 管理 | 列表/新建/编辑/删除，带进度与**断点续传**的资产下载（中断后可一键继续） |
| `/file` | 文件管理 | 在线浏览/编辑/新增/删除（Contents API 直提远程仓库）、**单文件下载（Android 原生流式 / Web·Windows blob 落盘，记录进「下载」页）**、图片预览、**PDF 在线预览（pdf.js 按页渲染，超大 PDF 也能预览）**、`.md` 源码/渲染双视图 |
| `/download` | 我的下载 | 下载记录、进度/断点续传、打开/安装/分享；**来源与构建记录（Action 构建 #、工作流、产物名 / Release 标签 / 仓库分支与文件路径）** |
| `/issue` | Issue 管理 | 列表（状态筛选、标签多选、最新关联提交列）、详情/评论、**Markdown 编辑器与渲染**、**仓库标签下拉管理（含 × 删除标签）** |
| `/pull` | Pull Request | 列表（跨 Fork 时显示 `owner:branch`）、详情/评论（Markdown）、文件 diff、审核（RECOMMEND 自动寻找有写权限账号代审）、合并、关闭、**新建时可选「来源仓库」跨 fork 提 PR（深链 `/pull?headOwner=&headRepo=`）** |
| `/log` | 操作日志 | 本地留痕、模块/级别过滤、导出、按保留天数自动清理 |
| `/settings` | 设置 | 主题（浅色/深色/跟随系统）、单页/多页签模式、自动同步与巡检、请求并发/超时/重试、**应用锁（PIN、口令加固、空闲/失焦自动锁定、邮箱验证码重置口令）**、备份/还原/危险操作 |

### GitHub 全站搜索与外部列表
- **入口**：仓库列表顶栏「搜GitHub」开关（桌面/移动都有）；开启后输入关键词即调 `GET /search/repositories`（450ms 防抖、序号丢弃过期响应、相关度/Stars/更新时间排序、分页翻页），有账号时用 PAT 搜索，无账号退回匿名搜索；关键词可直接带 GitHub qualifier（如 `language:vue stars:>1000`）
- **结果不落库**：搜索结果只做展示，不会自动写入账号列表或外部列表
  - 「进入查看」= 预览态（`gitgreen_preview_repo`，仅存当前上下文）：仓库设置/分支/Action/Release/文件等页面照常可用，顶栏仓库选择器带「浏览中」标签，点选列表内仓库自动退出预览
  - 「加入外部」= 落库（`gitgreen_adhoc_repos`）：写入外部列表并在列表中带「外部」标签，可随时「移除」；已在列表时按钮置灰
  - 「Fork」= 复用 Fork 弹窗（目标账号/改名/组织/仅默认分支），源仓库不在列表也不影响当前上下文

### Fork 功能细节
- **创建 Fork**（`POST /repos/{owner}/{repo}/forks`）：目标账号多选、可改名、可 Fork 到组织（`/user/orgs` 懒加载）、仅默认分支；202 异步提交后每 3s 轮询 `GET /repos/{owner}/{repo}`（60s 超时）等待就绪，成功自动切到目标账号并选中新仓库；错误映射 404=源仓库不可读 / 403=禁止 Fork 或权限不足 / 422=已存在同名 Fork
- **派生关系**：`GET /repos/{owner}/{repo}` 的 `parent`/`source` 展示直接上游与网络源（仓库设置页 + 仓库列表「源自 xxx」）
- **与上游差异**：跨网络 `GET /repos/{base}/compare/{OWNER:base...OWNER:head}`，`behind_by` 即本仓库落后上游的提交数
- **同步上游**（`POST /repos/{owner}/{repo}/merge-upstream`）：200 成功 / 409 冲突降级引导「向上游提 PR」/ 404 提示接口不可用走跨仓库 PR 或本地 Git；高危二次确认 + 写日志
- **跨 Fork 比较与提 PR**：分支管理页 base/head 各自选择仓库+分支；新建 PR 的 head 支持 `owner:branch`（来源仓库下拉 = 本仓库 + 同网络 fork 前 30，可手填）

### Issue 功能细节
- 新建/编辑：标题、**Markdown 描述编辑器**（工具栏 + 编辑/预览切换 + Ctrl+Enter 快捷提交，编辑弹窗支持全屏并自适应撑满）、**标签多选组件**（可选仓库已有标签、输入回车可新建；下拉每一项带 `×` 就地删除仓库标签并同步清理已选项）
- 详情：Markdown 渲染正文与评论、关联提交（timeline 提取 referenced/committed 提交，点击可打开提交详情弹窗）
- 列表新增"关联提交"列：自动取每个 issue 时间线中**最新关联提交**的短 SHA，点击打开与该处一致的提交详情弹窗；无关联则留空

## 三、技术栈

- **框架**：Vue 3（`<script setup>` + TypeScript）、Vue Router（hash）、Pinia
- **UI**：Element Plus（桌面形态）、Vant 4（移动形态）、双主题 CSS 变量
- **构建**：Vite 5 + vue-tsc；桌面壳 Electron；移动壳 Android（WebView + `MainActivity`）
- **HTTP**：axios（统一错误码封装、并发门闩、指数退避重试）
- **Markdown**：markdown-it（本地解析，禁用原始 HTML 防 XSS）
- **加密**：Web Crypto `AES-256-CBC` + `PBKDF2`；GitHub Secrets 用仓库 RSA 公钥（libsodium-compatible WebCrypto）加密（`sealSecret`）

## 四、目录结构

```
├─ android/                 # Android 壳工程（app/build.gradle 承载 APK 版本号）
├─ electron/                # Electron 主进程（本地 Git、文件对话框、CORS 注入、gitgreen:// 协议）
├─ scripts/
│  ├─ copy-dist.js          # 构建后把 dist 复制进 android 壳 assets/dist
│  └─ sync-android-version.js  # 从 package.json 同步 Android versionName/versionCode
├─ src/
│  ├─ api/                  # GitHub REST API 封装（见下）
│  ├─ components/           # 可复用组件
│  ├─ pages/                # 各功能页面（桌面/移动双形态 UI）
│  ├─ router/
│  ├─ stores/               # Pinia 状态
│  ├─ types/
│  └─ utils/                # 平台/加密/日志库/锁/邮箱/Markdown 工具
├─ dist/                    # Web/Electron 构建产物
└─ package.json
```

### 核心组件
- `MdEditor.vue`：Markdown 编辑器（工具栏插入语法、编辑/预览、自动增高、`fill` 全屏撑满模式）
- `MdRender.vue`：Markdown 渲染器（链接新窗口、代码块/表格/任务列表样式，禁用 HTML）
- `LabelSelect.vue`：标签多选 `el-select`（可选已有标签、回车新建、每项 `×`，`@remove` 回调用例自行处理删除）
- `FileDiffList.vue` / `SourceFilePreview.vue`：提交/PR 文件 diff 与源文件预览（`.md` 支持「渲染 / 源码」双视图，渲染复用 `MdRender`）
- `AppLock.vue` / `QrDialog.vue` / `ThemeSwitch.vue` / `ForkDialog.vue`：应用锁解锁 UI、二维码、主题切换、**Fork 弹窗（目标账号/改名/组织/仅默认分支）**
- `GithubSearchResults.vue`：**GitHub 全站模糊搜索结果面板**（桌面表格/移动卡片双形态、排序与分页、`进入查看` / `加入外部` / `Fork` 三个动作，`@enter` `@fork` 外抛由页面接管）
- `OpenLinkDialog.vue`：粘贴 GitHub 链接直达 Issue/PR/提交/文件/Release/Action（账号外仓库自动接入为「外部」）

### API 层（`src/api`）
- `request.ts`：axios 实例 + 统一返回 `ApiResult`（200/401/403/409/422/500）、**并发门闩**（默认为 4，可平滑扩容到 60 档，配置接管）、可选指数退避重试、路径分段编码 `encPath`、GitHub GET 防缓存时间戳
- `githubAccount.ts`：账号本地加密存取、PAT 校验（区分过期/失效）、导入导出（含主密钥材料）
- `githubRepo.ts` / `githubBranch.ts` / `githubCommit.ts`：仓库（含 `parent`/`source` 派生关系、**`searchRepos` 全站搜索**）、分支（保护规则、diff 对比、**跨网络 `owner:branch` 对比**）、提交
- `githubFork.ts`：创建 Fork（202 异步）、Fork 列表（排序/分页）、所属组织、**同步上游（`merge-upstream`）**
- `githubIssue.ts`：Issue、评论、时间线（关联提交）、仓库标签（列表/删除）、提交详情
- `githubPullRequest.ts`：PR、文件、审核、合并、关闭
- `githubAction.ts`：workflow/run/jobs（含 steps 步骤明细）/logs（同时回传 Job 与步骤）、仓库变量与密钥（RSA 密封）、产物、Check 注解
- `githubRelease.ts`：Release 的增删改查与详情（资产下载已统一走 `resumable.ts`）
- `resumable.ts`：**通用分片下载器**——带 `Range` 断点续传、`Content-Range` 解析总长、中断时把已收到字节打成分片交还调用方、完整性校验
- `githubFile.ts`：Contents API 树/内容/原始 Base64/Blob 兜底、在线增改删
- `githubSsh.ts`：SSH 公钥管理

## 五、安全体系（全部本地）

- **主密钥（MK）**：随机 32 字节，`AES-256-CBC` 包装后存本机
  - 日常：用设备密钥包装（`PBKDF2` 固定口令+本地盐派生）
  - **口令加固**：改用 PIN 派生密钥包装 MK；锁定态内存无 MK，任何数据不可解；忘记口令则数据不可恢复
- **PAT 加密**：`encryptPAT/decryptPAT`，仅在运行时解密进内存使用，绝不外传；旧版数据启动自动迁移到 MK 加密
- **应用锁**（`lockService.ts`）：PIN 口令 + 失败次数冷却 + 空闲/失焦/后台自动锁定 + 邮箱验证码重置（EmailJS，用户显式配置，无自建后端）
- **备份还原**（`db.ts`）：可选手工保管含密钥材料（salt+MK 包装+PIN 盐），跨设备还原后仍可解出凭证；可选不含凭证的分级备份
- **操作留痕**：所有敏感操作写 IndexedDB 操作日志（模块/动作/级别）

## 六、数据存储

- `localStorage`（本地端加密不在此列）：`gitgreen_settings`（设置）、`gitgreen_repo_meta`（仓库收藏/置顶/分组）、`gitgreen_branch_meta`（分支创建时间/备注）、`gitgreen_repo_watch`（Fork/Star 通知基线）、`gitgreen_accounts`（账号+密文 PAT）、`gitgreen_lock`/`gitgreen_pin_hash`（锁）、`gitgreen_crypto_*`（密钥材料）、`gitgreen_tabs`（多页签）
- `IndexedDB`（`gitgreen`）：操作日志、下载记录、项目动态通知、断点续传分片
- 全程无自建服务器；仅直连 `api.github.com` 及 GitHub 资产域名

## 七、开发与构建

```bash
npm install
npm run dev               # Web 开发（Vite）
npm run build             # 类型检查 + 产物（vue-tsc --noEmit && vite build）

# Windows 客户端
npm run electron:start    # 开发启动（需 VITE_DEV_SERVER_URL）
npm run electron:build    # 打包 NSIS 安装包
npm run electron:portable # 打包便携版

# Android APK
npm run apk:build         # 构建 dist → 复制进 android 壳 → gradle assembleDebug/Release
```

### Android 版本号同步
APK 安装界面显示的版本来自 `android/app/build.gradle` 的 `versionName/versionCode`，与 `package.json` 无关。
`apk:build` 会先执行 `scripts/sync-android-version.js`：从 `package.json` 读取版本写入 gradle，
`versionCode` 按 `主×10000 + 次×100 + 补丁` 推导（如 `1.3.0` → `10300`）。

## 八、关键配置项（`useSettingsStore`）

请求并发上限、请求超时、失败重试次数（运行时写入 `requestRuntime`，重启保留）、操作日志保留天数、自动巡检间隔、主题、页面模式等；配置变更即时应用到运行时。

### GitHub 公共加速（公共镜像）

设置页「GitHub 公共加速」只支持公共 GitHub 加速镜像，不做本机 HTTP/SOCKS 代理：

- 内置 `ghproxy.net`、`gh-proxy.com`、`ghfast.top`、`github.moeyy.xyz`、`mirror.ghproxy.com` 候选线路；支持添加多个自定义镜像（自定义名称 + https 前缀）、编辑/删除，并从内置或自定义镜像中选择一个使用；
- 支持「查找可用代理」：对内置公共代理候选池逐个做真实探测（不带 Token），自动把可用代理加入自定义列表并展示每个候选的可用状态；也支持添加前单独测试与「一键测试全部」；
- 开启后所有 GitHub API、文件预览/下载、Release 资产、Action Artifact、Action 日志、HTTPS Clone 等请求统一改写为「镜像前缀 + 原始 GitHub URL」；
- 公共镜像失败时默认自动回退直连 GitHub 并提示；
- 克隆/下载/文件/下载记录等处的链接统一展示当前加速链接并支持复制原始链接、二维码「加速/原始」切换；
- SSH 协议无法经由 HTTP 镜像加速，SSH 区域保留原 SSH 复制地址，同时展示 HTTPS 加速克隆地址；
- **安全提示**：开启全量公共加速后，携带 PAT 的请求与私有仓库内容也会经过第三方镜像，公共镜像通常只读（Push 可能无法完成）；配置保存在本地 `gitgreen_github_accelerator`，随备份迁移。

---

> 说明：本工具为开发者自用型工具，请妥善保管 PAT 权限与导出的备份文件；开启「口令加固」后请务必留存口令或配置邮箱重置，否则加密数据无法恢复。

## 九、软件免责声明

本软件为个人兴趣爱好开发产物，仅供个人学习、娱乐、非商业性质免费使用。

本人对本软件享有全部合法知识产权，**未经作者本人书面许可，任何单位及个人不得对本软件进行二次开发、修改、复刻、衍生创作，不得将本软件及相关资源用于商业盈利、引流变现、付费售卖等一切牟利行为**，严禁任何违规商用、二次开发及非法传播行为。

本软件无任何商业用途及商业服务属性，使用者在使用本软件的过程中，需自觉遵守当地法律法规及网络使用规范。因违规使用、私自篡改软件内容、非法商用、不当操作软件所造成的一切直接或间接损失、法律责任、纠纷风险等，均由使用者本人自行承担，软件作者不承担任何连带法律责任与相关后果。

凡下载、安装、使用本软件，即代表本人已完整阅读、理解并自愿接受本声明全部条款。