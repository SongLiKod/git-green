# Sync to Gitee

一个可复用的 GitHub Composite Action：把当前 GitHub 仓库的分支、标签和完整提交历史镜像到 Gitee。

## 在其他项目中使用

在目标仓库新建 `.github/workflows/sync-gitee.yml`：

```yaml
name: Sync to Gitee

on:
  push:
  delete:
  workflow_dispatch:
  schedule:
    - cron: '17 3 * * *'

permissions:
  contents: read

concurrency:
  group: sync-to-gitee
  cancel-in-progress: false

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: SongLiKod/git-green/.github/actions/sync-to-gitee@main
        with:
          gitee-username: ${{ secrets.GITEE_USERNAME }}
          gitee-token: ${{ secrets.GITEE_TOKEN }}
```

然后在目标仓库配置 Secrets：

| Secret | 必填 | 说明 |
| --- | --- | --- |
| `GITEE_USERNAME` | 是 | Gitee 用户名 |
| `GITEE_TOKEN` | 是 | Gitee 私人令牌，至少包含 `projects` 权限 |

可选参数直接写在 `with` 中：

```yaml
        with:
          gitee-username: ${{ secrets.GITEE_USERNAME }}
          gitee-token: ${{ secrets.GITEE_TOKEN }}
          gitee-owner: my-org          # 默认使用 gitee-username
          gitee-repo: my-repo          # 默认使用当前 GitHub 仓库名
          gitee-private: auto          # auto / true / false
          create-repo: true            # Gitee 仓库不存在时自动创建
          prune: false                 # true 时执行精确镜像并删除 Gitee 独有引用
```

> 建议把 `@main` 换成固定的 tag 或 commit SHA，避免上游变更影响你的流水线。

## 方式二：可复用 Workflow（workflow_call）

如果调用方不想自己写 steps，可以直接调用本仓库的可复用 workflow：

```yaml
name: Sync to Gitee

on:
  push:
  delete:
  workflow_dispatch:
    inputs:
      prune:
        description: '删除 Gitee 上多出的分支和标签'
        type: boolean
        default: false
  schedule:
    - cron: '17 3 * * *'

permissions:
  contents: read

jobs:
  sync:
    uses: SongLiKod/git-green/.github/workflows/sync-gitee-reusable.yml@main
    secrets: inherit
    with:
      # gitee-owner: my-org
      # gitee-repo: my-repo
      # gitee-private: auto
      # create-repo: true
      prune: ${{ inputs.prune || false }}
```

说明：

- `secrets: inherit` 会把调用方的 Secrets 传给可复用 workflow；也可以显式映射：
  ```yaml
  secrets:
    GITEE_USERNAME: ${{ secrets.GITEE_USERNAME }}
    GITEE_TOKEN: ${{ secrets.GITEE_TOKEN }}
  ```
- `workflow_call` 版本不需要调用方 checkout 仓库，Action 会自己 clone 源仓库。
- 可复用 workflow 内部固定引用 `.../.github/actions/sync-to-gitee@main`。如果调用方需要固定版本，请把 `sync-gitee-reusable.yml` 中的 `@main` 改成 tag/commit。

## 输入参数

| 参数 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `gitee-username` | 是 | - | Gitee 用户名 |
| `gitee-token` | 是 | - | Gitee 私人令牌 |
| `gitee-owner` | 否 | `gitee-username` | 目标空间，个人或组织 |
| `gitee-repo` | 否 | 当前 GitHub 仓库名 | 目标仓库名 |
| `gitee-private` | 否 | `auto` | `auto` 跟随源仓库可见性；也可强制 `true` / `false` |
| `create-repo` | 否 | `true` | Gitee 仓库不存在时是否自动创建 |
| `prune` | 否 | `false` | `true` 时使用 `git push --mirror`，会删除 Gitee 上多出的分支和标签 |
| `github-token` | 否 | `github.token` | 克隆源仓库使用的 Token；源仓库是当前仓库时无需填写 |

## 输出

| 输出 | 说明 |
| --- | --- |
| `gitee-repo-url` | Gitee 仓库网页地址 |

## 行为说明

- 同步所有分支、标签和完整提交历史。
- 默认保留 Gitee 上独有的分支/标签；需要精确镜像时设置 `prune: true`。
- 删除 GitHub 分支或标签时，会按 `delete` 事件精确删除 Gitee 对应引用。
- Gitee 仓库不存在时自动创建，`auto_init=false`，避免初始提交冲突。
- 首次同步后尝试把 Gitee 默认分支对齐到 GitHub 默认分支。
- 使用 Git 的 `http.extraheader` 传递凭据，不把 Token 拼进远程 URL；推送前会通过 Gitee `git-receive-pack` 鉴权探测自动选择可用的令牌用户名格式（`oauth2` / Gitee 用户名 / `gitee.com`），鉴权失败时直接给出明确原因。
- 检测到 Git LFS 时会给出 warning；Gitee 镜像可能缺少 LFS 对象。
- 只同步代码、分支、标签和提交，不同步 Releases、Issues、Actions Artifacts。

## 权限

调用方需要：

```yaml
permissions:
  contents: read
```

`github.token` 默认即可读取当前仓库。如果源仓库是私有仓库，当前仓库的 `GITHUB_TOKEN` 同样具备读取权限。

## 作为独立 Action 发布

当前 Action 位于本仓库的 `.github/actions/sync-to-gitee/`，其他仓库可以通过子目录路径引用：

```yaml
uses: SongLiKod/git-green/.github/actions/sync-to-gitee@main
```

如果希望发布到 GitHub Marketplace，建议新建一个独立公开仓库，把本目录内容放到仓库根目录（根目录包含 `action.yml`），然后打 tag 发布。

## 注意事项

- 仅支持 Linux Runner（使用 `bash`、`curl`、`base64 -w0`）。
- 私有仓库会消耗 GitHub Actions 分钟数。
- Gitee 目标仓库开启分支保护时，强制推送可能被拒绝。
- 大型仓库可能超过默认 30 分钟超时，调用方需要自行调整 `timeout-minutes`。
- 如果 Gitee 仓库已经存在，本 Action 不会修改它的可见性；私有源码请确认目标仓库本身也是私有的。
- 其他仓库引用本 Action 时，本仓库必须对该仓库可见；如果要公开复用，建议把 `.github/actions/sync-to-gitee/` 复制到独立的公开仓库，并以根目录 `action.yml` 发布。
