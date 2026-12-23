<template>
  <div v-if="booted">
    <AppLock />
    <el-container class="app-layout">
      <el-aside v-if="!isMobile" :width="collapsed ? '64px' : '210px'" class="app-aside">
        <div class="app-logo">{{ collapsed ? 'GG' : 'GitGreen' }}</div>
        <el-menu :default-active="route.path" :collapse="collapsed" :collapse-transition="false" router class="app-menu">
          <el-menu-item index="/dashboard">
            <el-icon><Odometer /></el-icon><template #title>仪表盘</template>
          </el-menu-item>
          <el-menu-item index="/account">
            <el-icon><User /></el-icon><template #title>账号管理</template>
          </el-menu-item>
          <el-menu-item index="/repo">
            <el-icon><Folder /></el-icon><template #title>仓库列表</template>
          </el-menu-item>
          <el-menu-item index="/repo-setting">
            <el-icon><Tools /></el-icon><template #title>仓库设置</template>
          </el-menu-item>
          <el-menu-item index="/forks">
            <el-icon><CopyDocument /></el-icon><template #title>Fork管理</template>
          </el-menu-item>
          <el-menu-item index="/branch">
            <el-icon><Share /></el-icon><template #title>分支管理</template>
          </el-menu-item>
          <el-menu-item index="/commits">
            <el-icon><Clock /></el-icon><template #title>提交历史</template>
          </el-menu-item>
          <el-menu-item index="/action">
            <el-icon><VideoPlay /></el-icon><template #title>Action流水线</template>
          </el-menu-item>
          <el-menu-item index="/release">
            <el-icon><Download /></el-icon><template #title>Release管理</template>
          </el-menu-item>
          <el-menu-item index="/file">
            <el-icon><Document /></el-icon><template #title>文件管理</template>
          </el-menu-item>
          <el-menu-item index="/issue">
            <el-icon><Tickets /></el-icon><template #title>Issue管理</template>
          </el-menu-item>
          <el-menu-item index="/pull">
            <el-icon><Connection /></el-icon><template #title>PullRequest</template>
          </el-menu-item>
          <el-menu-item index="/download">
            <el-icon><FolderOpened /></el-icon><template #title>我的下载</template>
          </el-menu-item>
          <el-menu-item index="/log">
            <el-icon><Notebook /></el-icon><template #title>操作日志</template>
          </el-menu-item>
          <el-menu-item index="/settings">
            <el-icon><Setting /></el-icon><template #title>设置</template>
          </el-menu-item>
        </el-menu>
        <div class="collapse-bar" @click="toggleCollapse">
          <el-icon><Expand v-if="collapsed" /><Fold v-else /></el-icon>
          <span v-if="!collapsed">收起</span>
        </div>
      </el-aside>
      <el-container direction="vertical" class="app-body">
        <!-- 桌面顶栏 -->
        <el-header v-if="!isMobile" class="app-header">
          <div class="header-left">
            <span class="header-label">当前账号</span>
            <el-select v-model="activeId" placeholder="请选择账号" style="width: 220px" @change="onSwitch">
              <el-option
                v-for="a in accountStore.accounts"
                :key="a.id"
                :label="a.remark ? `${a.remark}（${a.username}）` : a.username"
                :value="a.id"
              />
            </el-select>
            <template v-if="showContextBar">
              <span class="header-label">仓库</span>
              <el-select
                :model-value="repoStore.currentRepoFullName"
                placeholder="请选择仓库"
                filterable
                style="width: 260px"
                :loading="repoLoading"
                @update:model-value="(v: any) => repoStore.setCurrentRepo(String(v))"
              >
                <el-option v-for="r in repoStore.currentRepos" :key="r.full_name" :label="r.full_name" :value="r.full_name">
                  <span>{{ r.full_name }}</span>
                  <el-tag v-if="repoStore.isAdHocRepo(r.full_name)" size="small" type="info" effect="plain" style="margin-left: 8px">外部</el-tag>
                </el-option>
                <el-option
                  v-if="previewOption"
                  :label="`${previewOption.full_name}（浏览中）`"
                  :value="previewOption.full_name"
                />
              </el-select>
              <el-tag v-if="repoStore.currentRepoFullName && repoStore.isAdHocRepo(repoStore.currentRepoFullName)" size="small" type="info" effect="plain">外部</el-tag>
              <el-tag v-if="previewOption" size="small" type="warning" effect="plain">浏览</el-tag>
              <el-button link type="primary" @click="repoStore.refreshCurrent()">刷新</el-button>
            </template>
            <el-tag v-if="accountStore.activeAccount" :type="statusType" effect="dark" size="small">
              {{ statusText }}
            </el-tag>
            <span class="platform-tag">{{ platformName }}</span>
          </div>
          <div class="header-right">
            <el-tag
              v-if="acceleratorStore.enabled"
              class="acc-badge"
              type="success"
              effect="plain"
              size="small"
              :title="`当前公共加速线路：${acceleratorStore.activeMirror?.name}，点击前往设置`"
              @click="router.push('/settings')"
            >加速中 · {{ acceleratorStore.activeMirror?.name }}</el-tag>
            <NotificationBell />
            <el-button link type="primary" @click="openGithubSearch">
              <el-icon><Search /></el-icon>
              <span style="margin-left: 4px">GitHub搜索</span>
            </el-button>
            <el-button link type="primary" @click="openLinkVisible = true">
              <el-icon><Link /></el-icon>
              <span style="margin-left: 4px">打开链接</span>
            </el-button>
          </div>
        </el-header>
        <!-- 移动端顶栏 -->
        <header v-else class="mobile-header">
          <div class="mobile-title">{{ currentTitle }}</div>
          <div class="mobile-header-right">
            <van-tag
              v-if="acceleratorStore.enabled"
              type="primary"
              plain
              @click="router.push('/settings')"
            >加速</van-tag>
            <el-select
              v-if="showContextBar"
              :model-value="repoStore.currentRepoFullName"
              placeholder="仓库"
              filterable
              size="small"
              style="width: 150px"
              :loading="repoLoading"
              @update:model-value="(v: any) => repoStore.setCurrentRepo(String(v))"
            >
              <el-option
                v-for="r in repoStore.currentRepos"
                :key="r.full_name"
                :label="repoStore.isAdHocRepo(r.full_name) ? `${r.name}（外部）` : r.name"
                :value="r.full_name"
              />
              <el-option
                v-if="previewOption"
                :label="`${previewOption.name}（浏览中）`"
                :value="previewOption.full_name"
              />
            </el-select>
            <NotificationBell />
            <div class="icon-btn" title="GitHub搜索" @click="openGithubSearch">
              <el-icon :size="18"><Search /></el-icon>
            </div>
            <div class="icon-btn" title="打开链接" @click="openLinkVisible = true">
              <el-icon :size="18"><Link /></el-icon>
            </div>
            <div class="icon-btn" title="刷新" @click="onMobileRefresh">
              <el-icon :size="18"><RefreshRight /></el-icon>
            </div>
          </div>
        </header>
        <!-- 多标签页模式（仅桌面端） -->
        <div v-if="isDesktop && multiTab" class="tab-bar">
          <el-tabs
            :model-value="route.path"
            type="card"
            closable
            @tab-change="(p: any) => router.push(String(p))"
            @tab-remove="onTabRemove"
          >
            <el-tab-pane v-for="t in tabStore.tabs" :key="t.path" :name="t.path" :label="t.title" />
          </el-tabs>
        </div>
        <el-main class="app-main">
          <router-view v-slot="{ Component }">
            <keep-alive :include="tabStore.cachedNames">
              <component :is="Component" />
            </keep-alive>
          </router-view>
        </el-main>
        <!-- 移动端底部导航 -->
        <nav v-if="isMobile" class="mobile-tabbar">
          <template v-for="t in mobileTabs" :key="t.title">
            <div
              v-if="t.menu"
              class="mobile-tabbar__item"
              :class="{ 'is-active': repoTabActive }"
              @click="repoMenuVisible = true"
            >
              <el-icon :size="20"><Folder /></el-icon>
              <span class="mobile-tabbar__label">{{ repoTabLabel }}</span>
            </div>
            <router-link
              v-else
              :to="t.path"
              class="mobile-tabbar__item"
              :class="{ 'is-active': route.path === t.path }"
            >
              <el-icon :size="20"><component :is="t.icon" /></el-icon>
              <span class="mobile-tabbar__label">{{ t.title }}</span>
            </router-link>
          </template>
        </nav>
        <van-action-sheet
          v-model:show="repoMenuVisible"
          :actions="repoMenuActions"
          cancel-text="取消"
          close-on-click-action
          title="仓库功能"
          @select="onRepoMenuSelect"
        />
        <OpenLinkDialog v-model="openLinkVisible" />
      </el-container>
    </el-container>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Folder, FolderOpened, Tools, Share, Clock, VideoPlay, Download, Document, Setting, Notebook, Expand, Fold, RefreshRight, Odometer, Tickets, Connection, Link, CopyDocument, Search } from '@element-plus/icons-vue'
import AppLock from '@/components/AppLock.vue'
import OpenLinkDialog from '@/components/OpenLinkDialog.vue'
import NotificationBell from '@/components/NotificationBell.vue'
import { useAccountStore } from '@/stores/useAccountStore'
import { useRepoStore } from '@/stores/useRepoStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useTabStore } from '@/stores/useTabStore'
import { useNotifyStore } from '@/stores/useNotifyStore'
import { useAcceleratorStore } from '@/stores/useAcceleratorStore'
import { initCrypto } from '@/utils/crypto'
import { initLock } from '@/utils/lockService'
import { getPlatform, isWindowsClient, useIsMobile } from '@/utils/platform'

const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const repoStore = useRepoStore()
const settingsStore = useSettingsStore()
const tabStore = useTabStore()
const notifyStore = useNotifyStore()
const acceleratorStore = useAcceleratorStore()

const booted = ref(false)
const activeId = ref('')

/* ---------- 移动端自适应（Android 客户端或窄屏） ---------- */
const isMobile = useIsMobile()

const currentTitle = computed(() => String(route.meta.title || 'GitGreen'))

const mobileTabs: { path: string; title: string; icon?: unknown; menu?: boolean }[] = [
  { path: '/dashboard', title: '首页', icon: Odometer },
  { path: '/account', title: '账号', icon: User },
  { path: '', title: '仓库', menu: true },
  { path: '/download', title: '下载', icon: FolderOpened },
  { path: '/log', title: '日志', icon: Notebook },
  { path: '/settings', title: '设置', icon: Setting }
]

/* 仓库功能菜单（移动端底部「仓库」Tab 弹出） */
const repoPages = ['/repo', '/repo-setting', '/forks', '/branch', '/commits', '/action', '/release', '/file', '/issue', '/pull']
const repoMenuVisible = ref(false)
const openLinkVisible = ref(false)
const repoTabActive = computed(() => repoPages.includes(route.path))
const repoTabLabel = computed(() => (repoTabActive.value ? currentTitle.value : '仓库'))
const repoMenuBase = [
  { name: '仓库列表', path: '/repo' },
  { name: '仓库设置', path: '/repo-setting' },
  { name: 'Fork管理', path: '/forks' },
  { name: '分支管理', path: '/branch' },
  { name: '提交历史', path: '/commits' },
  { name: 'Action流水线', path: '/action' },
  { name: 'Release管理', path: '/release' },
  { name: '文件管理', path: '/file' },
  { name: 'Issue管理', path: '/issue' },
  { name: 'PullRequest', path: '/pull' }
]
/** 当前所在仓库功能项在菜单中高亮标注「当前」，末尾追加「打开链接」入口 */
const repoMenuActions = computed(() => [
  ...repoMenuBase.map(a =>
    route.path === a.path ? { ...a, subname: '当前使用中', color: 'var(--color-primary)' } : { ...a }
  ),
  { name: '打开链接', subname: '粘贴 GitHub URL 跳转' }
])

function onRepoMenuSelect(action: { path?: string; name?: string }) {
  if (action.name === '打开链接') {
    openLinkVisible.value = true
    return
  }
  if (action.path) router.push(action.path)
}

function onMobileRefresh() {
  if (showContextBar.value) repoStore.refreshCurrent()
  else accountStore.checkAll()
}

/** 顶栏「GitHub搜索」：任意页面一键进入 GitHub 全站模糊搜索（落到仓库列表并开启搜索范围，输入框自动聚焦） */
function openGithubSearch() {
  repoStore.githubSearchMode = true
  if (route.path !== '/repo') router.push('/repo')
}

const collapsed = computed(() => settingsStore.config.menuCollapsed)
const isDesktop = isWindowsClient()
const multiTab = computed(() => settingsStore.config.pageMode === 'multi')

/** 仅仓库相关页面显示顶部 仓库 选择上下文 */
const showContextBar = computed(() =>
  ['/repo-setting', '/forks', '/branch', '/commits', '/action', '/release', '/file', '/issue', '/pull'].includes(route.path)
)

const repoLoading = computed(() => !!repoStore.loadingMap[repoStore.currentAccountId])

/** 搜索结果「进入查看」的预览仓库：不在任何列表中，顶栏额外补一个可选中项 */
const previewOption = computed(() => {
  const p = repoStore.previewRepo
  if (!p || p.full_name !== repoStore.currentRepoFullName) return null
  return repoStore.currentRepos.some(r => r.full_name === p.full_name) ? null : p
})

function toggleCollapse() {
  settingsStore.update({ menuCollapsed: !settingsStore.config.menuCollapsed })
}

const platformName = computed(() => {
  const p = getPlatform()
  return p === 'windows' ? 'Windows客户端' : p === 'android' ? 'Android客户端' : 'Web网页端'
})

const statusType = computed(() => {
  const s = accountStore.activeAccount?.status
  return s === 'normal' ? 'success' : s === 'expired' ? 'warning' : 'danger'
})

const statusText = computed(() => {
  const s = accountStore.activeAccount?.status
  return s === 'normal' ? '正常' : s === 'expired' ? '已过期' : '已失效'
})

function onSwitch(id: string) {
  accountStore.switchAccount(id)
  repoStore.setCurrentAccount(id)
}

function onTabRemove(path: any) {
  const next = tabStore.remove(String(path))
  if (String(path) === route.path) {
    router.push(next || '/account')
  }
}

/** 多标签页模式：路由变化登记页签 */
watch(
  () => route.path,
  () => {
    if (!isDesktop || !multiTab.value) return
    tabStore.open({ path: route.path, name: String(route.name || ''), title: String(route.meta.title || route.path) })
  },
  { immediate: true }
)

/* ---------- 定时任务：Token巡检 / 仓库自动同步（受设置控制） ---------- */
let inspectionTimer: number | undefined
let syncTimer: number | undefined

function scheduleInspection() {
  if (inspectionTimer) window.clearInterval(inspectionTimer)
  const { inspectionEnabled, inspectionIntervalMinutes } = settingsStore.config
  if (inspectionEnabled && inspectionIntervalMinutes > 0) {
    inspectionTimer = window.setInterval(() => accountStore.checkAll(false), inspectionIntervalMinutes * 60 * 1000)
  }
}

function scheduleSync() {
  if (syncTimer) window.clearInterval(syncTimer)
  const { autoSyncEnabled, syncInterval } = settingsStore.config
  if (autoSyncEnabled && syncInterval > 0) {
    syncTimer = window.setInterval(() => {
      for (const acc of accountStore.accounts) repoStore.loadRepos(acc.id, true)
    }, syncInterval * 60 * 1000)
  }
}

function scheduleNotify() {
  const { notifyEnabled, notifyIntervalMinutes } = settingsStore.config
  notifyStore.startPolling(notifyEnabled ? notifyIntervalMinutes : 0)
}

watch(() => [settingsStore.config.inspectionEnabled, settingsStore.config.inspectionIntervalMinutes], scheduleInspection)
watch(() => [settingsStore.config.autoSyncEnabled, settingsStore.config.syncInterval], scheduleSync)
watch(() => [settingsStore.config.notifyEnabled, settingsStore.config.notifyIntervalMinutes], scheduleNotify)

let lastFallbackNotice = 0
function onAcceleratorFallback() {
  if (!acceleratorStore.enabled) return
  const now = Date.now()
  if (now - lastFallbackNotice < 4000) return
  lastFallbackNotice = now
  ElMessage.warning('公共加速线路请求失败，本次已回退直连 GitHub')
}

onMounted(async () => {
  settingsStore.init()
  await initCrypto()
  await initLock()
  await acceleratorStore.init()
  window.addEventListener('gitgreen:accelerator-fallback', onAcceleratorFallback)
  accountStore.reload()
  // 优先恢复刷新前的账号+仓库选择（持久化），无效时回退到当前激活账号
  const restoreId =
    repoStore.currentAccountId && accountStore.accounts.some(a => a.id === repoStore.currentAccountId)
      ? repoStore.currentAccountId
      : accountStore.activeId
  activeId.value = restoreId
  if (restoreId) repoStore.setCurrentAccount(restoreId)
  booted.value = true
  accountStore.checkAll(false)
  scheduleInspection()
  scheduleSync()
  await notifyStore.load()
  scheduleNotify()
})

onBeforeUnmount(() => {
  if (inspectionTimer) window.clearInterval(inspectionTimer)
  if (syncTimer) window.clearInterval(syncTimer)
  notifyStore.stopPolling()
  window.removeEventListener('gitgreen:accelerator-fallback', onAcceleratorFallback)
})
</script>

<style scoped>
.app-layout {
  height: 100vh;
  height: 100dvh;
}
.app-body {
  flex-direction: column;
  min-width: 0;
}
.app-aside {
  background: var(--bg-card);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  transition: width 0.2s ease;
}
.app-logo {
  height: 60px;
  line-height: 60px;
  text-align: center;
  font-size: 22px;
  font-weight: 700;
  color: var(--color-primary);
  letter-spacing: 1px;
  white-space: nowrap;
  overflow: hidden;
}
.app-menu {
  border-right: none;
  background: transparent;
  flex: 1;
  overflow-y: auto;
}
.app-menu:not(.el-menu--collapse) {
  width: 100%;
}
.app-menu :deep(.el-menu-item) {
  color: var(--text-main);
}
.app-menu :deep(.el-menu-item:hover) {
  background: rgba(0, 148, 88, 0.1);
  color: var(--color-primary);
}
.app-menu :deep(.el-menu-item.is-active) {
  background: var(--color-primary) !important;
  color: #fff !important;
  font-weight: 600;
}
.app-menu :deep(.el-menu-item.is-active .el-icon) {
  color: #fff;
}
.collapse-bar {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-top: 1px solid var(--border-color);
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 13px;
  user-select: none;
}
.collapse-bar:hover {
  color: var(--color-primary);
}
.app-header {
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}
.header-label {
  color: var(--text-secondary);
  font-size: 14px;
}
.platform-tag {
  font-size: 12px;
  color: var(--text-secondary);
}
.tab-bar {
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
  padding: 6px 12px 0;
}
.tab-bar :deep(.el-tabs__header) {
  margin: 0;
}
.app-main {
  background: var(--bg-page);
  padding: 16px;
  overflow: auto;
}
/* ---------- 移动端 ---------- */
.mobile-header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  padding-top: calc(10px + env(safe-area-inset-top, 0px));
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
  position: sticky;
  top: 0;
  z-index: 9;
}
.mobile-title {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.acc-badge {
  cursor: pointer;
  flex-shrink: 0;
}
.mobile-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  cursor: pointer;
  color: var(--text-secondary);
}
.icon-btn:hover {
  background: rgba(0, 148, 88, 0.1);
  color: var(--color-primary);
}
.mobile-tabbar {
  flex: none;
  height: 56px;
  display: flex;
  border-top: 1px solid var(--border-color);
  background: var(--bg-card);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.mobile-tabbar__item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--text-secondary);
  text-decoration: none;
}
.mobile-tabbar__item.is-active {
  color: var(--color-primary);
}
.mobile-tabbar__label {
  font-size: 11px;
}
</style>

<style>
/* 全局移动端适配（跨组件生效） */
@media (max-width: 768px) {
  .app-main {
    padding: 10px;
  }
  .page-toolbar {
    flex-wrap: wrap;
  }
  .page .el-col-6,
  .page .el-col-12,
  .page .el-col-18 {
    width: 100%;
    max-width: 100%;
    flex: 0 0 100%;
  }
  .setting-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .el-dialog {
    width: 92% !important;
    max-width: 520px;
  }
}

/* ---------- 移动端 Vant 页面通用样式 ---------- */
.m-toolbar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px 2px;
}
.m-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 10px;
  margin: 10px 12px;
  padding: 12px;
}
.m-card-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
/* 移动端列表行号（设置「列表显示序号」开启时显示） */
.m-idx {
  flex: none;
  align-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 5px;
  border-radius: 4px;
  font-family: Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-primary);
  background: rgba(0, 148, 88, 0.08);
}
.m-idx--cell {
  margin-right: 6px;
}
.m-card-title {
  flex: 1;
  min-width: 0;
}
.m-card-title .t {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-main);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.m-sub {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.m-meta {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 8px;
}
.m-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.m-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}
.m-popup {
  padding: 16px;
  max-height: 78vh;
  overflow: auto;
}
.m-popup-title {
  font-size: 16px;
  font-weight: 700;
  text-align: center;
  margin-bottom: 14px;
  color: var(--text-main);
}
.m-code {
  background: var(--bg-page);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 10px;
  font-size: 12px;
  font-family: Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 60vh;
  overflow: auto;
}
.m-logs {
  background: #0d1117;
  color: #c9d1d9;
  border-radius: 8px;
  padding: 10px;
  height: 64vh;
  overflow: auto;
  font-size: 11.5px;
  font-family: Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-all;
}
.m-section-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-main);
  margin: 14px 12px 6px;
}
.m-yml :deep(textarea),
.m-yml textarea {
  font-family: Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.img-view-m {
  border: 1px solid var(--border-color);
  border-radius: 8px;
  max-height: 56vh;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-page);
}
.img-view-m img {
  max-width: 100%;
  max-height: 56vh;
}
</style>
