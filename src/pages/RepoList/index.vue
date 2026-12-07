<template>
  <div class="page" :class="{ 'is-desktop': !isMobile }">
    <!-- 移动端形态（Vant） -->
    <template v-if="isMobile">
      <van-search
        ref="mSearchRef"
        v-model="searchKw"
        :placeholder="ghMode ? '模糊搜索 GitHub 上的仓库（名称/描述/语言）' : '跨账号全局搜索仓库'"
        shape="round"
      />
      <van-tabs v-model:active="accountTabIndex" shrink>
        <van-tab v-for="acc in accountStore.accounts" :key="acc.id" :title="acc.remark || acc.username" />
      </van-tabs>
      <div class="m-toolbar">
        <!-- 搜索范围：本地（已加载仓库） / GitHub（全站模糊搜索，结果不入列） -->
        <van-button size="small" :type="ghMode ? 'default' : 'primary'" :plain="ghMode" @click="ghMode = false">本地</van-button>
        <van-button size="small" :type="ghMode ? 'primary' : 'default'" :plain="!ghMode" @click="ghMode = true">GitHub搜索</van-button>
        <van-button type="primary" size="small" @click="createVisible = true">新建远程仓库</van-button>
        <van-button size="small" :loading="loading" @click="repoStore.refreshCurrent()">刷新</van-button>
        <van-button size="small" plain :type="onlyFavorite ? 'warning' : 'default'" @click="onlyFavorite = !onlyFavorite">
          {{ onlyFavorite ? '看全部' : '只看收藏' }}
        </van-button>
        <van-button size="small" plain :type="onlyOwn ? 'warning' : 'default'" @click="onlyOwn = !onlyOwn">
          {{ onlyOwn ? '看全部' : '只看我创建' }}
        </van-button>
        <van-button size="small" plain :type="onlyAdHoc ? 'warning' : 'default'" @click="onlyAdHoc = !onlyAdHoc">
          {{ onlyAdHoc ? '看全部' : '只看外部' }}
        </van-button>
      </div>

      <!-- GitHub 全站模糊搜索：仅展示结果，点击「进入查看」不入列，点「加入外部」才写入外部列表 -->
      <GithubSearchResults v-if="ghMode" :keyword="searchKw" @enter="enterForView" @fork="openFork" @close="exitGhSearch" />

      <van-empty v-if="displayRepos.length === 0" :description="emptyText" />
      <div v-for="(r, idx) in displayRepos" :key="r.full_name" class="m-card" @click="openSheet(r)">
        <div class="m-card-head">
          <span v-if="settings.config.showRowIndex" class="m-idx">{{ idx + 1 }}</span>
          <div class="m-card-title">
            <div class="t">
              <span v-if="repoStore.getMeta(r.full_name).pin" style="color: var(--color-primary)">★ </span>{{ r.name }}
            </div>
            <div class="m-sub">{{ r.description || '暂无简介' }}</div>
          </div>
          <div class="m-tags" style="margin-top: 0">
            <van-tag :type="r.private ? 'warning' : 'success'">{{ r.private ? '私有' : '公开' }}</van-tag>
            <van-tag v-if="r.fork" type="primary">Fork</van-tag>
            <van-tag v-if="repoStore.isAdHocRepo(r.full_name)" type="default">外部</van-tag>
          </div>
        </div>
        <div class="m-meta">
          <span>{{ r.language || '-' }}</span>
          <span>★ {{ r.stargazers_count }}</span>
          <span>Fork {{ r.forks_count }}</span>
          <span>{{ new Date(r.updated_at).toLocaleDateString() }}</span>
        </div>
        <div class="m-actions" @click.stop>
          <van-button size="mini" :type="repoStore.getMeta(r.full_name).favorite ? 'warning' : 'default'" plain @click="repoStore.toggleFavorite(r.full_name)">
            {{ repoStore.getMeta(r.full_name).favorite ? '取消收藏' : '收藏' }}
          </van-button>
          <van-button size="mini" :type="repoStore.getMeta(r.full_name).pin ? 'primary' : 'default'" plain @click="repoStore.togglePin(r.full_name)">
            {{ repoStore.getMeta(r.full_name).pin ? '取消置顶' : '置顶' }}
          </van-button>
          <van-button size="mini" type="primary" plain @click="enterRepo(r)">进入</van-button>
          <van-button size="mini" plain @click="onForkRepo(r)">Fork</van-button>
          <van-button size="mini" plain @click="openClone(r)">克隆</van-button>
          <van-button v-if="repoStore.isAdHocRepo(r.full_name)" size="mini" type="warning" plain @click="onRemoveAdHoc(r)">移除</van-button>
          <van-button v-else size="mini" type="danger" plain @click="onDeleteRepo(r)">删除</van-button>
        </div>
      </div>

      <van-action-sheet
        v-model:show="sheetVisible"
        :actions="sheetActions"
        cancel-text="取消"
        close-on-click-action
        @select="onSheetSelect"
      />

      <van-popup v-model:show="createVisible" position="bottom" round>
        <div class="m-popup">
          <div class="m-popup-title">新建远程仓库</div>
          <van-cell-group inset>
            <van-field v-model="createForm.name" label="仓库名" placeholder="my-repo" required />
            <van-field v-model="createForm.description" label="简介" />
            <van-cell title="私有仓库">
              <template #value><van-switch v-model="createForm.private" size="20" /></template>
            </van-cell>
          </van-cell-group>
          <van-button block type="primary" style="margin-top: 14px" @click="submitCreate">创建</van-button>
        </div>
      </van-popup>

      <van-popup v-model:show="cloneVisible" position="bottom" round>
        <div class="m-popup">
          <div class="m-popup-title">克隆 {{ cloneRepo?.name || '' }}</div>
          <van-cell-group inset>
            <van-cell title="HTTPS" :label="cloneRepo ? cloneUrls(cloneRepo).https : ''" :is-link="false">
              <template #value>
                <van-button size="mini" plain @click="cloneRepo && showCloneQr(cloneRepo, cloneUrls(cloneRepo).https, 'HTTPS')">二维码</van-button>
              </template>
            </van-cell>
            <template v-if="cloneRepo && isCustomHost(cloneRepo)">
              <van-cell title="SSH" :label="cloneUrls(cloneRepo).ssh" :is-link="false">
                <template #value>
                  <van-button size="mini" plain @click="cloneRepo && showCloneQr(cloneRepo, cloneUrls(cloneRepo).ssh, 'SSH')">二维码</van-button>
                </template>
              </van-cell>
              <van-cell title="默认SSH" :label="defaultSshUrl(cloneRepo)" :is-link="false">
                <template #value>
                  <van-button size="mini" plain @click="cloneRepo && showCloneQr(cloneRepo, defaultSshUrl(cloneRepo), '默认SSH')">二维码</van-button>
                </template>
              </van-cell>
            </template>
            <van-cell v-else title="SSH" :label="cloneRepo ? cloneUrls(cloneRepo).ssh : ''" :is-link="false">
              <template #value>
                <van-button size="mini" plain @click="cloneRepo && showCloneQr(cloneRepo, cloneUrls(cloneRepo).ssh, 'SSH')">二维码</van-button>
              </template>
            </van-cell>
          </van-cell-group>
          <div class="m-actions">
            <van-button block plain @click="copyClone(cloneRepo ? cloneUrls(cloneRepo).https : '')">复制 HTTPS</van-button>
            <template v-if="cloneRepo && isCustomHost(cloneRepo)">
              <van-button block plain @click="copyClone(cloneRepo ? cloneUrls(cloneRepo).ssh : '')">复制 SSH</van-button>
              <van-button block plain @click="copyClone(cloneRepo ? defaultSshUrl(cloneRepo) : '')">复制 默认SSH</van-button>
            </template>
            <van-button v-else block plain @click="copyClone(cloneRepo ? cloneUrls(cloneRepo).ssh : '')">复制 SSH</van-button>
          </div>
          <div class="m-sub" style="margin: 10px 16px">配置了自定义 SSH 主机时才显示两个 SSH 地址</div>
        </div>
      </van-popup>
    </template>

    <!-- 桌面形态（Element Plus） -->
    <template v-else>
    <div class="page-toolbar">
      <el-input
        ref="deskSearchRef"
        v-model="searchKw"
        :placeholder="ghMode ? '输入关键词模糊搜索 GitHub 上的仓库（名称/描述/语言，支持 qualifier）' : '跨账号全局搜索仓库（名称/简介）'"
        clearable
        style="width: 340px"
      />
      <!-- 搜索范围分段：本地（已加载仓库）/ GitHub（全站模糊搜索，结果不入列） -->
      <el-segmented v-model="scopeValue" :options="scopeOptions" size="small" style="width: 176px" />
      <el-button type="primary" @click="createVisible = true">新建远程仓库</el-button>
      <el-button :loading="loading" @click="repoStore.refreshCurrent()">刷新仓库</el-button>
    </div>

    <!-- GitHub 全站模糊搜索结果：「进入查看」不入列，点「加入外部」才写入外部列表 -->
    <GithubSearchResults v-if="ghMode" :keyword="searchKw" @enter="enterForView" @fork="openFork" @close="exitGhSearch" />

    <el-row :gutter="14">
      <!-- 树形结构：账号 → 仓库列表（默认向左折叠成窄条，账号节点默认收起） -->
      <el-col :span="treeCollapsed ? 1 : 6">
        <el-card shadow="never" class="tree-card" :class="{ collapsed: treeCollapsed }">
          <template #header>
            <div
              class="tree-header"
              :title="treeCollapsed ? '展开账号仓库树' : '折叠账号仓库树'"
              @click="treeCollapsed = !treeCollapsed"
            >
              <span class="tree-header-title">
                <el-icon class="tree-header-arrow"><component :is="treeCollapsed ? ArrowRight : ArrowDown" /></el-icon>
                <span class="tree-header-text">账号仓库树</span>
              </span>
              <el-button
                v-if="!treeCollapsed && accountKeys.length"
                link
                type="primary"
                size="small"
                @click.stop="toggleExpandAll"
              >{{ allAccountExpanded ? '全部收起' : '全部展开' }}</el-button>
            </div>
          </template>
          <el-tree
            ref="treeRef"
            :data="treeData"
            node-key="key"
            :expand-on-click-node="false"
            highlight-current
            @node-click="onNodeClick"
            @node-expand="onNodeExpand"
            @node-collapse="onNodeCollapse"
          >
            <template #default="{ data }">
              <span class="tree-node" :class="{ active: data.key === currentKey }">
                <span v-if="data.isAccount" class="tree-account">●</span>
                {{ data.label }}
                <el-tag v-if="data.isAccount && data.id === accountStore.activeId" size="small" type="success">当前</el-tag>
              </span>
            </template>
          </el-tree>
          <el-empty v-if="accountStore.accounts.length === 0" description="请先添加账号" :image-size="60" />
        </el-card>
      </el-col>

      <!-- 仓库信息列表 -->
      <el-col :span="treeCollapsed ? 23 : 18" class="repo-col">
        <el-card shadow="never" class="repo-list-card">
          <template #header>
            <div class="card-header">
              <span>{{ searchKw ? `全局搜索：${searchKw}` : accountTitle }}</span>
              <div>
                <el-checkbox v-model="onlyFavorite">只看收藏</el-checkbox>
                <el-checkbox v-model="onlyOwn">只看我创建的（隐藏 Fork）</el-checkbox>
                <el-checkbox v-model="onlyAdHoc">只看外部</el-checkbox>
              </div>
            </div>
          </template>
          <el-table :data="displayRepos" border stripe v-loading="loading" height="100%">
            <el-table-column v-if="settings.config.showRowIndex" type="index" label="#" width="55" />
            <el-table-column label="仓库" min-width="200">
              <template #default="{ row }">
                <div class="repo-name">
                  <el-icon v-if="repoStore.getMeta(row.full_name).pin" color="var(--color-primary)">★</el-icon>
                  <span class="link-text" @click="selectRepo(row)">{{ row.full_name }}</span>
                  <el-tag size="small" :type="row.private ? 'warning' : 'success'">{{ row.private ? '私有' : '公开' }}</el-tag>
                  <el-tag v-if="row.fork" size="small" type="primary">Fork</el-tag>
                  <el-tag v-if="row.archived" size="small" type="info">已归档</el-tag>
                  <el-tag v-if="repoStore.isAdHocRepo(row.full_name)" size="small" type="info" effect="plain">外部</el-tag>
                </div>
                <div class="repo-desc">
                  {{ row.description || '暂无简介' }}
                  <span v-if="row.fork && row.source" class="fork-source">· 源自 {{ row.source.full_name }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="language" label="语言" width="100" />
            <el-table-column label="Stars" width="80">
              <template #default="{ row }">{{ row.stargazers_count }}</template>
            </el-table-column>
            <el-table-column label="Forks" width="80">
              <template #default="{ row }">
                <span class="forks-link" @click="openForks(row)">{{ row.forks_count }}</span>
              </template>
            </el-table-column>
            <el-table-column label="分组" width="110">
              <template #default="{ row }">
                <el-select
                  :model-value="repoStore.getMeta(row.full_name).group"
                  size="small"
                  placeholder="未分组"
                  @update:model-value="(v: string) => repoStore.setRepoGroup(row.full_name, v)"
                >
                  <el-option v-for="g in repoGroups" :key="g" :label="g" :value="g" />
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="更新时间" width="160">
              <template #default="{ row }">{{ new Date(row.updated_at).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column label="操作" width="340" fixed="right">
              <template #default="{ row }">
                <el-button link :type="repoStore.getMeta(row.full_name).favorite ? 'warning' : ''" @click="repoStore.toggleFavorite(row.full_name)">
                  {{ repoStore.getMeta(row.full_name).favorite ? '取消收藏' : '收藏' }}
                </el-button>
                <el-button link :type="repoStore.getMeta(row.full_name).pin ? 'primary' : ''" @click="repoStore.togglePin(row.full_name)">
                  {{ repoStore.getMeta(row.full_name).pin ? '取消置顶' : '置顶' }}
                </el-button>
                <el-button link type="primary" @click="openClone(row)">克隆</el-button>
                <el-button link @click="onForkRepo(row)">Fork</el-button>
                <el-button link @click="selectRepo(row)">进入</el-button>
                <el-button v-if="repoStore.isAdHocRepo(row.full_name)" link type="warning" @click="onRemoveAdHoc(row)">移除</el-button>
                <el-button v-else link type="danger" @click="onDeleteRepo(row)">删除</el-button>
              </template>
            </el-table-column>
            <template #empty>
              <span class="empty-text">{{ emptyText }}</span>
            </template>
          </el-table>
        </el-card>

        <!-- 本地Git能力：仅 Windows 客户端（Electron）开放 -->
        <el-card v-if="isWindows" shadow="never" class="git-card">
          <template #header>本地 Git（Windows 客户端独有）</template>
          <el-alert v-if="!repoStore.currentRepo" type="info" :closable="false" title="请先在上方选择仓库" />
          <template v-else>
            <div class="git-toolbar">
              <el-input v-model="gitDir" placeholder="本地目录（留空则克隆到当前工作目录）" style="width: 300px" />
              <el-select v-model="gitBranch" placeholder="切换分支" style="width: 180px">
                <el-option v-for="b in branchOptions" :key="b" :label="b" :value="b" />
              </el-select>
              <el-button type="primary" :loading="gitRunning" @click="runGit(['clone', '', gitTarget()], '克隆')">克隆</el-button>
              <el-button :loading="gitRunning" @click="runGit(['pull'])">Pull</el-button>
              <el-button :loading="gitRunning" @click="runGit(['push'])">Push</el-button>
              <el-button :loading="gitRunning" :disabled="!gitBranch" @click="runGit(['checkout', gitBranch])">分支切换</el-button>
              <el-button :loading="gitRunning" @click="runGit(['status', '--short'])">状态</el-button>
            </div>
            <pre class="git-output">{{ gitOutput || 'Git 命令输出将显示在这里（软件内闭环执行，不跳转任何外部程序）' }}</pre>
          </template>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="createVisible" title="新建远程仓库" width="460px">
      <el-form label-width="80px">
        <el-form-item label="仓库名" required>
          <el-input v-model="createForm.name" placeholder="my-repo" />
        </el-form-item>
        <el-form-item label="简介">
          <el-input v-model="createForm.description" />
        </el-form-item>
        <el-form-item label="可见性">
          <el-radio-group v-model="createForm.private">
            <el-radio :value="false">公开</el-radio>
            <el-radio :value="true">私有</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" @click="submitCreate">创建</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="cloneVisible" :title="`克隆 ${cloneRepo?.full_name || ''}`" width="560px">
      <div class="clone-row">
        <span class="clone-label">HTTPS</span>
        <el-input :model-value="cloneRepo ? cloneUrls(cloneRepo).https : ''" readonly />
        <el-button @click="copyClone(cloneRepo ? cloneUrls(cloneRepo).https : '')">复制</el-button>
        <el-button @click="showCloneQr(cloneRepo, cloneRepo ? cloneUrls(cloneRepo).https : '', 'HTTPS')">二维码</el-button>
      </div>
      <template v-if="cloneRepo && isCustomHost(cloneRepo)">
        <div class="clone-row">
          <span class="clone-label">SSH</span>
          <el-input :model-value="cloneRepo ? cloneUrls(cloneRepo).ssh : ''" readonly />
          <el-button @click="copyClone(cloneRepo ? cloneUrls(cloneRepo).ssh : '')">复制</el-button>
          <el-button @click="showCloneQr(cloneRepo, cloneRepo ? cloneUrls(cloneRepo).ssh : '', 'SSH')">二维码</el-button>
        </div>
        <div class="clone-row">
          <span class="clone-label">默认SSH</span>
          <el-input :model-value="cloneRepo ? defaultSshUrl(cloneRepo) : ''" readonly />
          <el-button @click="copyClone(cloneRepo ? defaultSshUrl(cloneRepo) : '')">复制</el-button>
          <el-button @click="showCloneQr(cloneRepo, cloneRepo ? defaultSshUrl(cloneRepo) : '', '默认SSH')">二维码</el-button>
        </div>
      </template>
      <div v-else class="clone-row">
        <span class="clone-label">SSH</span>
        <el-input :model-value="cloneRepo ? cloneUrls(cloneRepo).ssh : ''" readonly />
        <el-button @click="copyClone(cloneRepo ? cloneUrls(cloneRepo).ssh : '')">复制</el-button>
        <el-button @click="showCloneQr(cloneRepo, cloneRepo ? cloneUrls(cloneRepo).ssh : '', 'SSH')">二维码</el-button>
      </div>
      <div class="form-tip">SSH 使用账号自定义主机（账号管理里可修改）；配置了自定义主机时才额外展示 默认SSH 地址</div>
    </el-dialog>

    </template>

    <!-- 弹窗挂在页面根节点：移动端/桌面端共用 -->
    <QrDialog v-model="qrVisible" :text="qrText" :title="qrTitle" />
    <ForkDialog v-model="forkVisible" :repo="forkRepo" />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'RepoList' })
import { computed, nextTick, onActivated, onMounted, reactive, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { TreeInstance } from 'element-plus'
import { ArrowDown, ArrowRight } from '@element-plus/icons-vue'
import { useAccountStore } from '@/stores/useAccountStore'
import { useRepoStore } from '@/stores/useRepoStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import type { GitHubRepo } from '@/api/githubRepo'
import { getBranches } from '@/api/githubBranch'
import { isWindowsClient, useIsMobile } from '@/utils/platform'
import QrDialog from '@/components/QrDialog.vue'
import ForkDialog from '@/components/ForkDialog.vue'
import GithubSearchResults from '@/components/GithubSearchResults.vue'

const accountStore = useAccountStore()
const repoStore = useRepoStore()
const settings = useSettingsStore()
const isWindows = isWindowsClient()
const isMobile = useIsMobile()
const router = useRouter()
const route = useRoute()

const searchKw = ref('')
/**
 * 搜索范围：本地（跨账号已加载仓库）/ GitHub（全站模糊搜索）。
 * 状态放在 store，App 顶栏「GitHub搜索」入口与页内分段选择器共用。
 */
const ghMode = computed({
  get: () => repoStore.githubSearchMode,
  set: (v: boolean) => {
    repoStore.githubSearchMode = v
  }
})
/** 桌面端分段选择器（本地 / GitHub搜索） */
const scopeValue = computed({
  get: () => (ghMode.value ? 'github' : 'local'),
  set: (v: string | number) => {
    ghMode.value = String(v) === 'github'
  }
})
const scopeOptions = [
  { label: '本地', value: 'local' },
  { label: 'GitHub搜索', value: 'github' }
]

/* ---------- 搜索框聚焦：顶栏「GitHub搜索」一键进入或页内切换范围时自动聚焦 ---------- */
const deskSearchRef = ref<any>()
const mSearchRef = ref<any>()

function focusSearch() {
  nextTick(() => {
    const root = deskSearchRef.value?.$el || mSearchRef.value?.$el
    const input = root && typeof root.querySelector === 'function' ? root.querySelector('input') : null
    input?.focus()
  })
}

watch(ghMode, v => {
  if (v) focusSearch()
})
onActivated(() => {
  if (ghMode.value) focusSearch()
})

/** 退出 GitHub 全站搜索：关掉搜索范围并清空关键词，面板与列表筛选都不留残余 */
function exitGhSearch() {
  ghMode.value = false
  searchKw.value = ''
}
const onlyFavorite = ref(false)
/** 只看自己创建的仓库：隐藏从别的仓库 Fork/克隆过来的仓库 */
const onlyOwn = ref(false)
const onlyAdHoc = ref(false)
const createVisible = ref(false)
const createForm = reactive({ name: '', description: '', private: false })
const currentKey = ref('')

/** 账号仓库树面板：默认折叠，点击卡片标题栏展开/收起 */
const treeCollapsed = ref(true)
const treeRef = ref<TreeInstance>()
/** 当前已展开的账号节点 key（账号节点默认收起） */
const expandedKeys = ref<string[]>([])

const loading = computed(() => !!repoStore.loadingMap[repoStore.currentAccountId])

const accountTitle = computed(() => {
  const acc = accountStore.accounts.find(a => a.id === repoStore.currentAccountId)
  return acc ? `${acc.remark || acc.username} 的仓库` : '请选择账号'
})

interface TreeNode {
  key: string
  label: string
  isAccount: boolean
  id: string
  children?: TreeNode[]
}

const treeData = computed<TreeNode[]>(() =>
  accountStore.accounts.map(acc => {
    const repos = repoStore.reposByAccount[acc.id] || []
    return {
      key: `acc:${acc.id}`,
      label: acc.remark ? `${acc.remark}（${acc.username}）` : acc.username,
      isAccount: true,
      id: acc.id,
      children: repoStore
        .sortedRepos(repos)
        .filter(r => !onlyOwn.value || !r.fork)
        .map(r => ({
          key: `repo:${acc.id}:${r.full_name}`,
          label: repoStore.isAdHocRepo(r.full_name) ? `${r.name}（外部）` : r.name,
          isAccount: false,
          id: r.full_name
        }))
    }
  })
)

/** 记录账号节点的展开状态（箭头点击时由 el-tree 事件驱动） */
function onNodeExpand(data: TreeNode) {
  markExpanded(data.key, true)
}
function onNodeCollapse(data: TreeNode) {
  markExpanded(data.key, false)
}

function markExpanded(key: string, expanded: boolean) {
  const exists = expandedKeys.value.includes(key)
  if (expanded && !exists) expandedKeys.value.push(key)
  if (!expanded && exists) expandedKeys.value = expandedKeys.value.filter(k => k !== key)
}

/** 程序化展开/收起某个账号节点 */
function setNodeExpanded(key: string, expanded: boolean) {
  const node = treeRef.value?.getNode(key)
  if (!node) return
  if (expanded) node.expand()
  else node.collapse()
  markExpanded(key, expanded)
}

/** 有仓库的账号节点 key（叶子账号节点无展开箭头，不参与展开/收起） */
const accountKeys = computed(() => treeData.value.filter(n => (n.children?.length ?? 0) > 0).map(n => n.key))

/** 账号节点是否已全部展开 */
const allAccountExpanded = computed(() => {
  const keys = accountKeys.value
  return keys.length > 0 && keys.every(k => expandedKeys.value.includes(k))
})

/** 卡片头部「全部展开 / 全部收起」 */
function toggleExpandAll() {
  const expand = !allAccountExpanded.value
  accountKeys.value.forEach(key => setNodeExpanded(key, expand))
}

/** 刷新仓库等数据变化会重建树节点并重置展开状态，按记录恢复账号节点的展开 */
watch(
  treeData,
  async () => {
    await nextTick()
    for (const key of expandedKeys.value) {
      const node = treeRef.value?.getNode(key)
      if (node && !node.isLeaf && !node.expanded) node.expand()
    }
  }
)

/** 按「只看收藏 / 只看我创建 / 只看外部」过滤 */
function applyFilters(list: GitHubRepo[]): GitHubRepo[] {
  return list.filter(
    r =>
      (!onlyFavorite.value || repoStore.getMeta(r.full_name).favorite) &&
      // 自己创建 = 非 Fork；Fork 仓库不进入「只看我创建」结果
      (!onlyOwn.value || !r.fork) &&
      (!onlyAdHoc.value || repoStore.isAdHocRepo(r.full_name))
  )
}

const displayRepos = computed<GitHubRepo[]>(() => {
  if (searchKw.value.trim()) {
    return applyFilters(repoStore.search(searchKw.value).map(item => item.repo))
  }
  return applyFilters(repoStore.sortedRepos(repoStore.currentRepos))
})

const emptyText = computed(() => {
  if (ghMode.value && searchKw.value.trim()) return '本地列表未匹配到仓库，可查看上方「GitHub 全站搜索」结果'
  if (onlyOwn.value) return '暂无自己创建的仓库（已隐藏从其它仓库 Fork 过来的仓库），可关闭「只看我创建」查看全部'
  if (onlyAdHoc.value) return '暂无外部仓库，可通过顶栏「打开链接」或「搜GitHub → 加入外部」接入账号外的仓库'
  return '暂无仓库，请从左侧选择账号或点击「新建远程仓库」'
})

const repoGroups = computed(() => {
  const groups = new Set<string>()
  for (const m of Object.values(repoStore.metaMap)) if (m.group) groups.add(m.group)
  return Array.from(groups)
})

function onNodeClick(node: TreeNode) {
  currentKey.value = node.key
  if (node.isAccount) {
    repoStore.setCurrentAccount(node.id)
    // 点击账号节点：同时展开/收起其下的仓库列表
    const treeNode = treeRef.value?.getNode(node.key)
    if (treeNode && !treeNode.isLeaf) setNodeExpanded(node.key, !treeNode.expanded)
  } else {
    const accountId = node.key.split(':')[1]
    if (repoStore.currentAccountId !== accountId) repoStore.setCurrentAccount(accountId)
    repoStore.setCurrentRepo(node.id)
  }
}

function selectRepo(row: GitHubRepo) {
  repoStore.selectRepo(row.full_name)
  ElMessage.success(`已选中仓库 ${row.full_name}，可进入设置/分支/Action/Release/文件模块`)
}

/* ---------- 克隆地址 ---------- */
const cloneVisible = ref(false)
const cloneRepo = ref<GitHubRepo | null>(null)

function cloneUrls(row: GitHubRepo): { https: string; ssh: string } {
  const accId = repoStore.findAccountIdByRepo(row.full_name) || repoStore.currentAccountId
  const acc = accountStore.accounts.find(a => a.id === accId)
  const host = acc?.sshHost?.trim() || 'github.com'
  return {
    https: `https://github.com/${row.full_name}.git`,
    ssh: `git@${host}:${row.full_name}.git`
  }
}

const qrVisible = ref(false)
const qrText = ref('')
const qrTitle = ref('')
function showCloneQr(row: GitHubRepo | null, text: string, label: string) {
  if (!row) return
  qrText.value = text
  qrTitle.value = `${row.name} · ${label}克隆地址`
  qrVisible.value = true
}

function isCustomHost(row: GitHubRepo): boolean {
  const accId = repoStore.findAccountIdByRepo(row.full_name) || repoStore.currentAccountId
  const acc = accountStore.accounts.find(a => a.id === accId)
  return (acc?.sshHost?.trim() || 'github.com') !== 'github.com'
}

function openClone(row: GitHubRepo) {
  cloneRepo.value = row
  cloneVisible.value = true
}

function defaultSshUrl(row: GitHubRepo): string {
  return `git@github.com:${row.full_name}.git`
}

function copyClone(text: string) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => ElMessage.success('已复制克隆地址'),
      () => ElMessage.warning('复制失败，请手动复制')
    )
  } else {
    ElMessage.warning('复制失败，请手动复制')
  }
}

/* ---------- 移动端辅助 ---------- */
const accountTabIndex = computed({
  get: () => Math.max(0, accountStore.accounts.findIndex(a => a.id === repoStore.currentAccountId)),
  set: (i: number) => {
    const acc = accountStore.accounts[i]
    if (acc) repoStore.setCurrentAccount(acc.id)
  }
})

const sheetVisible = ref(false)
const sheetRepo = ref<GitHubRepo | null>(null)
const sheetBase = [
  { name: '仓库设置', path: '/repo-setting' },
  { name: 'Fork管理', path: '/forks' },
  { name: '分支管理', path: '/branch' },
  { name: 'Action流水线', path: '/action' },
  { name: 'Release管理', path: '/release' },
  { name: '文件管理', path: '/file' }
]
/** 当前所在功能项高亮标注「当前」 */
const sheetActions = computed(() =>
  sheetBase.map(a => (route.path === a.path ? { ...a, subname: '当前使用中', color: 'var(--color-primary)' } : { ...a }))
)

function openSheet(r: GitHubRepo) {
  sheetRepo.value = r
  sheetVisible.value = true
}

function onSheetSelect(action: { path: string }) {
  if (!sheetRepo.value) return
  repoStore.selectRepo(sheetRepo.value.full_name)
  router.push(action.path)
}

function enterRepo(r: GitHubRepo) {
  repoStore.selectRepo(r.full_name)
  router.push('/repo-setting')
}

/* ---------- GitHub 全站搜索结果的操作 ---------- */
/** 「进入查看」：仅把搜索结果设为当前仓库上下文供各功能页使用，不写入外部列表；
 *  进入后自动退出全站搜索，返回仓库列表时不再残留搜索面板 */
function enterForView(r: GitHubRepo) {
  const listed = repoStore.findAccountIdByRepo(r.full_name)
  if (listed) repoStore.selectRepo(r.full_name)
  else repoStore.enterPreviewRepo(r)
  exitGhSearch()
  ElMessage.success(
    listed
      ? `已进入 ${r.full_name}，可查看设置/分支/Action/Release/文件等能力`
      : `正在查看 ${r.full_name}（未加入列表，点击「加入外部」后才会进入外部列表）`
  )
  router.push('/repo-setting')
}

/** 搜索结果「Fork」：源仓库不在列表中，不改动当前仓库上下文 */
function openFork(r: GitHubRepo) {
  forkRepo.value = r
  forkVisible.value = true
}

/* ---------- Fork ---------- */
const forkVisible = ref(false)
const forkRepo = ref<GitHubRepo | null>(null)

/** 打开 Fork 弹窗（把该仓库设为当前仓库上下文，供 ForkDialog 读取） */
function onForkRepo(r: GitHubRepo) {
  repoStore.selectRepo(r.full_name)
  forkRepo.value = r
  forkVisible.value = true
}

/** 点击 Forks 计数进入 Fork 管理页（先把该仓库设为当前仓库） */
function openForks(r: GitHubRepo) {
  repoStore.selectRepo(r.full_name)
  router.push('/forks')
}

async function submitCreate() {
  if (!createForm.name.trim()) {
    ElMessage.warning('请输入仓库名')
    return
  }
  const ok = await repoStore.createRepo({
    name: createForm.name.trim(),
    description: createForm.description.trim() || undefined,
    private: createForm.private
  })
  if (ok) {
    createVisible.value = false
    createForm.name = ''
    createForm.description = ''
    createForm.private = false
  }
}

async function onDeleteRepo(row: GitHubRepo) {
  try {
    await ElMessageBox.confirm(
      `高危操作：即将永久删除远程仓库「${row.full_name}」及其全部数据，不可恢复！`,
      '删除远程仓库',
      { type: 'error', confirmButtonText: '确认删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  await repoStore.deleteRepo(row.owner.login, row.name)
}

/** 移除「打开链接」临时接入的外部仓库（仅清理本地，不触碰远程） */
async function onRemoveAdHoc(row: GitHubRepo) {
  try {
    await ElMessageBox.confirm(
      `将从本地列表移除外部仓库「${row.full_name}」（仅清理应用内记录，不影响远程仓库；之后可通过「打开链接」再次接入）。`,
      '移除外部仓库',
      { type: 'warning', confirmButtonText: '确认移除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  const ok = await repoStore.removeAdHocRepo(row.full_name)
  if (ok) ElMessage.success(`外部仓库 ${row.full_name} 已从本地移除`)
  else ElMessage.warning('未找到该外部仓库记录')
}

/* ---------- 本地 Git（仅 Windows / Electron） ---------- */
const gitDir = ref('')
const gitBranch = ref('')
const gitRunning = ref(false)
const gitOutput = ref('')
const branchOptions = ref<string[]>([])

function gitTarget(): string {
  return gitDir.value.trim() || repoStore.currentRepo?.name || '.'
}

async function gitCloneUrl(): Promise<string> {
  const repo = repoStore.currentRepo
  if (!repo) return ''
  const pat = await accountStore.getPat(repoStore.currentAccountId)
  return `https://x-access-token:${pat}@github.com/${repo.full_name}.git`
}

async function runGit(args: string[], label?: string) {
  const repo = repoStore.currentRepo
  if (!repo || !window.electronAPI) return
  gitRunning.value = true
  if (args[0] === 'clone') args[1] = await gitCloneUrl()
  const cwd = args[0] === 'clone' ? undefined : gitTarget()
  const res = await window.electronAPI.gitExec(args, cwd)
  gitOutput.value =
    `$ git ${args[0] === 'clone' ? 'clone <token-url> ...' : args.join(' ')}\n${res.stdout}${res.stderr}\n[退出码 ${res.code}]`
  gitRunning.value = false
  if (res.code === 0 && label) ElMessage.success(`${label}完成`)
}

async function loadBranchOptions() {
  const ctx = repoStore.currentOwnerName()
  if (!ctx) return
  const pat = await accountStore.getPat(repoStore.currentAccountId)
  if (!pat) return
  const res = await getBranches(pat, ctx.owner, ctx.repo)
  if (res.code === 200) branchOptions.value = (res.data || []).map(b => b.name)
}

onMounted(async () => {
  if (ghMode.value) focusSearch()
  if (!repoStore.currentAccountId && accountStore.activeId) repoStore.setCurrentAccount(accountStore.activeId)
  for (const acc of accountStore.accounts) repoStore.loadRepos(acc.id)
  if (isWindows) {
    const stop = setInterval(() => {
      if (repoStore.currentRepo && branchOptions.value.length === 0) {
        clearInterval(stop)
        loadBranchOptions()
      }
    }, 1000)
  }
})
</script>

<style scoped>
/* 桌面端：页面撑满可视高度，下方行区域自适应拉伸，列表底部不再留白 */
.page.is-desktop {
  min-height: 100%;
  display: flex;
  flex-direction: column;
}
.page.is-desktop > .el-row {
  flex: 1 1 auto;
}
.page-toolbar {
  margin-bottom: 14px;
  display: flex;
  gap: 10px;
}
.tree-card {
  min-height: 400px;
  /* 拉满所在列高度，与右侧列表底部对齐，避免列下方留空 */
  height: 100%;
}
/* 右侧：列表卡片弹性填满剩余高度，下方 Git 卡片保持自然高度 */
.repo-col {
  display: flex;
  flex-direction: column;
}
/* 列表卡片与表格一起拉伸填满行高，卡片底部不留空白 */
.repo-list-card {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.repo-list-card :deep(.el-card__body) {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.repo-list-card :deep(.el-table) {
  flex: 1 1 auto;
  min-height: 0;
}
/* 折叠状态：向左收成一条窄轨，仅保留可点击的标题条 */
.tree-card.collapsed {
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.tree-card.collapsed :deep(.el-card__header) {
  flex: 1;
  display: flex;
  padding: 14px 4px;
}
.tree-card.collapsed :deep(.el-card__body) {
  display: none;
}
.tree-card.collapsed .tree-header {
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
}
.tree-card.collapsed .tree-header-title {
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.tree-card.collapsed .tree-header-text {
  writing-mode: vertical-rl;
  font-size: 12px;
  letter-spacing: 2px;
  white-space: nowrap;
}
.tree-card.collapsed .tree-header-arrow {
  font-size: 16px;
}
/* 窄窗口下轨道只留箭头，避免竖排文字被裁切 */
@media (max-width: 900px) {
  .tree-card.collapsed :deep(.el-card__header) {
    padding: 14px 2px;
  }
  .tree-card.collapsed .tree-header-text {
    display: none;
  }
}
.tree-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
}
.tree-header-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.tree-header-arrow {
  color: var(--text-secondary);
}
.tree-node {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.tree-node.active {
  color: var(--color-primary);
  font-weight: 600;
}
.tree-account {
  color: var(--color-primary);
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.repo-name {
  display: flex;
  align-items: center;
  gap: 6px;
}
.link-text {
  color: var(--color-primary);
  cursor: pointer;
  font-weight: 600;
}
.clone-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.clone-label {
  width: 52px;
  flex: none;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
}
.form-tip {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 20px;
}
.repo-desc {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 4px;
}
.fork-source {
  color: var(--color-primary);
  margin-left: 4px;
}
.forks-link {
  color: var(--color-primary);
  cursor: pointer;
  font-weight: 600;
}
.forks-link:hover {
  text-decoration: underline;
}
.git-card {
  margin-top: 14px;
}
.git-toolbar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.git-output {
  background: var(--bg-page);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 10px;
  min-height: 80px;
  max-height: 220px;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  color: var(--text-main);
}
.empty-text {
  color: var(--text-secondary);
}
</style>
