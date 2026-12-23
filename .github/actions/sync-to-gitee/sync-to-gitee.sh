#!/usr/bin/env bash
#
# Composite action implementation: mirror the current GitHub repository to Gitee.
# All inputs are passed through environment variables by action.yml.

set -euo pipefail

# 无人值守环境禁止 Git 交互式询问账号密码，失败时直接输出明确错误
export GIT_TERMINAL_PROMPT=0

die() {
  echo "::error::$*" >&2
  exit 1
}

info() {
  echo "::notice::$*"
}

: "${GITEE_USERNAME:?input gitee-username is required}"
: "${GITEE_TOKEN:?input gitee-token is required}"
: "${GH_TOKEN:?input github-token is required}"
: "${SOURCE_REPOSITORY:?SOURCE_REPOSITORY is required}"

# 清理复制粘贴 Secret 时可能带入的换行/回车
GITEE_USERNAME="$(printf '%s' "${GITEE_USERNAME}" | tr -d '\r\n')"
GITEE_TOKEN="$(printf '%s' "${GITEE_TOKEN}" | tr -d '\r\n')"
GITEE_OWNER="$(printf '%s' "${GITEE_OWNER:-}" | tr -d '\r\n')"
GITEE_OWNER="${GITEE_OWNER:-${GITEE_USERNAME}}"
GITEE_REPO="$(printf '%s' "${GITEE_REPO:-}" | tr -d '\r\n')"
GITEE_REPO="${GITEE_REPO:-${SOURCE_REPOSITORY#*/}}"

case "${GITEE_PRIVATE:-auto}" in
  auto | '')
    GITEE_PRIVATE="${SOURCE_PRIVATE:-false}"
    ;;
  true | false) ;;
  *)
    die "input gitee-private must be auto, true or false"
    ;;
esac

case "${CREATE_REPO:-true}" in
  true | false) ;;
  *) die "input create-repo must be true or false" ;;
esac

case "${PRUNE:-false}" in
  true | false) ;;
  *) die "input prune must be true or false" ;;
esac

if printf '%s' "${GITEE_REPO}" | grep -qE '[[:space:]/]'; then
  die "input gitee-repo must be a simple repository name (no spaces or slashes)"
fi

api_base="https://gitee.com/api/v5"
repo_api="${api_base}/repos/${GITEE_OWNER}/${GITEE_REPO}"
repo_web="https://gitee.com/${GITEE_OWNER}/${GITEE_REPO}"

echo "Source: ${SOURCE_REPOSITORY}"
echo "Target: ${GITEE_OWNER}/${GITEE_REPO} (private=${GITEE_PRIVATE})"

# ---------------------------------------------------------------------------
# 1. Make sure the Gitee repository exists.
# ---------------------------------------------------------------------------
# 提前校验 Gitee 令牌有效性；401 直接给出明确提示，避免到 push 阶段才报
# "could not read Username for 'https://gitee.com'"。
token_status="$(
  curl -sS --connect-timeout 10 --max-time 60 \
    -o /dev/null -w '%{http_code}' \
    -H "Authorization: Bearer ${GITEE_TOKEN}" \
    "${api_base}/user"
)" || die "无法访问 Gitee API，请检查网络"
if [ "${token_status}" = "401" ]; then
  die "GITEE_TOKEN 无效、已过期或已被重置（HTTP 401），请到 Gitee 重新生成私人令牌（至少勾选 projects 权限）并更新 GitHub Secret"
fi

status="$(
  curl -sS --connect-timeout 10 --max-time 60 \
    -o /dev/null -w '%{http_code}' \
    -H "Authorization: Bearer ${GITEE_TOKEN}" \
    "${repo_api}"
)" || die "无法访问 Gitee API，请检查网络"

if [ "${status}" = "200" ]; then
  info "Gitee 仓库已存在：${GITEE_OWNER}/${GITEE_REPO}"
elif [ "${status}" = "404" ]; then
  if [ "${CREATE_REPO}" != "true" ]; then
    die "Gitee 仓库 ${GITEE_OWNER}/${GITEE_REPO} 不存在，且 create-repo=false"
  fi

  owner_lc="$(printf '%s' "${GITEE_OWNER}" | tr '[:upper:]' '[:lower:]')"
  user_lc="$(printf '%s' "${GITEE_USERNAME}" | tr '[:upper:]' '[:lower:]')"
  if [ "${owner_lc}" = "${user_lc}" ]; then
    create_url="${api_base}/user/repos"
  else
    create_url="${api_base}/orgs/${GITEE_OWNER}/repos"
  fi

  info "创建 Gitee 仓库：${GITEE_OWNER}/${GITEE_REPO}"
  if ! curl -sS -f --connect-timeout 10 --max-time 60 -X POST "${create_url}" \
    -H "Authorization: Bearer ${GITEE_TOKEN}" \
    --data-urlencode "name=${GITEE_REPO}" \
    --data-urlencode "path=${GITEE_REPO}" \
    --data-urlencode "private=${GITEE_PRIVATE}" \
    --data-urlencode "auto_init=false" \
    >/dev/null; then
    die "创建 Gitee 仓库失败，请确认 GITEE_TOKEN 具备 projects 权限，且 GITEE_OWNER 有建仓权限"
  fi
else
  die "检查 Gitee 仓库失败（HTTP ${status}），请确认 GITEE_TOKEN 有效且具备 projects 权限"
fi

# ---------------------------------------------------------------------------
# 2. Clone the source repository as a mirror.
# ---------------------------------------------------------------------------
work_dir="$(mktemp -d)"
trap 'rm -rf "${work_dir}"' EXIT

source_host="${SOURCE_SERVER_URL#*://}"
source_host="${source_host%/}"
source_url="https://${source_host}/${SOURCE_REPOSITORY}.git"

# Use http.extraheader instead of embedding tokens in URLs, so tokens do not
# leak through remote URLs in Git error messages.
source_auth="$(printf 'x-access-token:%s' "${GH_TOKEN}" | base64 -w0)"
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0="http.https://${source_host}/.extraheader"
export GIT_CONFIG_VALUE_0="AUTHORIZATION: basic ${source_auth}"

info "克隆源仓库：${SOURCE_REPOSITORY}"
if ! git clone --mirror "${source_url}" "${work_dir}/repo.git"; then
  die "克隆源仓库失败，请确认 github-token 具备 contents: read 权限"
fi

if git -C "${work_dir}/repo.git" show HEAD:.gitattributes 2>/dev/null | grep -q 'filter=lfs'; then
  echo "::warning::源仓库使用了 Git LFS，Gitee 镜像可能缺少 LFS 对象。"
fi

cd "${work_dir}/repo.git"

# Add Gitee credentials as a second Git config entry.
# Gitee 私人令牌在 HTTPS Git 推送鉴权时可能接受固定用户名 oauth2 / 实际用户名 / gitee.com，
# 先用 git-receive-pack 的 info/refs 做无副作用鉴权探测，选出可用的一组后再推送。
gitee_receive_url="https://gitee.com/${GITEE_OWNER}/${GITEE_REPO}.git/info/refs?service=git-receive-pack"
gitee_basic_user=""
gitee_auth=""
gitee_auth_status=""
for candidate_user in "oauth2" "${GITEE_USERNAME}" "gitee.com"; do
  [ -n "${candidate_user}" ] || continue
  candidate_auth="$(printf '%s:%s' "${candidate_user}" "${GITEE_TOKEN}" | base64 -w0)"
  check_status="$(
    curl -sS --connect-timeout 10 --max-time 60 \
      -o /dev/null -w '%{http_code}' \
      -H "Authorization: Basic ${candidate_auth}" \
      "${gitee_receive_url}"
  )" || die "无法访问 Gitee Git 服务，请检查网络"
  if [ "${check_status}" = "200" ]; then
    gitee_basic_user="${candidate_user}"
    gitee_auth="${candidate_auth}"
    break
  fi
  gitee_auth_status="${check_status}"
done
if [ -z "${gitee_auth}" ]; then
  die "Gitee HTTPS 推送鉴权失败（HTTP ${gitee_auth_status:-unknown}）：GITEE_TOKEN 可能无效、已过期/被重置、缺少 projects 权限，或 GITEE_OWNER/GITEE_REPO 指向错误或无权限仓库。请重新生成 Gitee 私人令牌并更新 GitHub Secret 后重试。"
fi
info "Gitee HTTPS 推送鉴权校验通过（用户名类型：${gitee_basic_user}）"

export GIT_CONFIG_COUNT=2
export GIT_CONFIG_KEY_1="http.https://gitee.com/.extraheader"
export GIT_CONFIG_VALUE_1="Authorization: Basic ${gitee_auth}"

die_push_failed() {
  die "推送到 Gitee 失败：请检查 GITEE_TOKEN 是否有效且具备 projects 权限（令牌已过期/被重置时需更新 Secret），并确认 GITEE_OWNER/GITEE_REPO 正确、Gitee 仓库未开启阻止强推的分支保护。"
}

# ---------------------------------------------------------------------------
# 3. Push branches and tags.
# ---------------------------------------------------------------------------
gitee_url="https://gitee.com/${GITEE_OWNER}/${GITEE_REPO}.git"

if [ "${PRUNE}" = "true" ]; then
  info "精确镜像：删除 Gitee 上多出的分支和标签"
  if ! git push --mirror "${gitee_url}"; then
    die_push_failed
  fi
else
  info "同步分支和标签：保留 Gitee 上独有的引用"
  if ! git push --all --force "${gitee_url}"; then
    die_push_failed
  fi
  if ! git push --tags --force "${gitee_url}"; then
    die_push_failed
  fi

  # Branch/tag deletion does not emit a push event. Handle it explicitly so
  # deleted refs can be removed without enabling full --mirror pruning.
  if [ "${EVENT_NAME:-}" = "delete" ] && [ -n "${DELETED_REF:-}" ]; then
    if [ "${DELETED_REF_TYPE:-}" = "tag" ]; then
      deleted_ref="refs/tags/${DELETED_REF}"
    else
      deleted_ref="refs/heads/${DELETED_REF}"
    fi
    if ! git push "${gitee_url}" --delete "${deleted_ref}"; then
      echo "::warning::Gitee 上不存在 ${deleted_ref}，跳过删除。"
    fi
  fi
fi

# ---------------------------------------------------------------------------
# 4. Align the Gitee default branch (best effort).
# ---------------------------------------------------------------------------
if [ -n "${SOURCE_DEFAULT_BRANCH:-}" ]; then
  if ! curl -sS -f --connect-timeout 10 --max-time 60 -o /dev/null -X PATCH "${repo_api}" \
    -H "Authorization: Bearer ${GITEE_TOKEN}" \
    --data-urlencode "default_branch=${SOURCE_DEFAULT_BRANCH}"; then
    echo "::warning::自动设置 Gitee 默认分支失败，请到 Gitee 仓库设置中手动确认。"
  fi
fi

# ---------------------------------------------------------------------------
# 5. Outputs and run summary.
# ---------------------------------------------------------------------------
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "gitee-repo-url=${repo_web}" >>"${GITHUB_OUTPUT}"
fi

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  if [ "${PRUNE}" = "true" ]; then
    sync_mode="mirror (prune Gitee-only refs)"
  else
    sync_mode="branches + tags (preserve Gitee-only refs)"
  fi
  {
    echo "### GitHub → Gitee"
    echo ""
    echo "- Source: \`${SOURCE_REPOSITORY}\`"
    echo "- Target: [\`${GITEE_OWNER}/${GITEE_REPO}\`](${repo_web})"
    echo "- Mode: ${sync_mode}"
  } >>"${GITHUB_STEP_SUMMARY}"
fi

info "同步完成：${repo_web}"
