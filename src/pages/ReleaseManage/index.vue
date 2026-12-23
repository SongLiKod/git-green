<template>
  <div class="page">
    <!-- 移动端形态（Vant） -->
    <template v-if="isMobile">
      <van-empty v-if="!ctx" description="请在顶栏选择仓库" />
      <template v-else>
        <div class="m-toolbar">
          <van-button type="primary" size="small" @click="openCreate">新建Release</van-button>
          <van-button size="small" :loading="loading" @click="loadReleases">刷新</van-button>
        </div>
        <van-empty v-if="releases.length === 0" description="暂无 Release" />
        <div v-for="(r, idx) in visibleReleases" :key="r.id" class="m-card">
          <div class="m-card-head">
            <span v-if="settings.config.showRowIndex" class="m-idx">{{ idx + 1 }}</span>
            <div class="m-card-title">
              <div class="t">{{ r.tag_name }}</div>
              <div class="m-sub">{{ r.name && r.name !== r.tag_name ? r.name : '' }} {{ r.published_at ? new Date(r.published_at).toLocaleDateString() : '未发布' }}</div>
            </div>
            <van-tag v-if="r.draft">草稿</van-tag>
            <van-tag v-else-if="r.prerelease" type="warning">测试版</van-tag>
            <van-tag v-else type="success">正式版</van-tag>
          </div>
          <div class="m-actions">
            <van-button size="mini" type="primary" plain @click="openDetail(r)">详情/下载（{{ r.assets.length }}）</van-button>
            <van-button size="mini" plain @click="openEdit(r)">编辑</van-button>
            <van-button size="mini" type="danger" plain @click="onDelete(r)">删除</van-button>
          </div>
        </div>
        <van-button v-if="releasesHasMore" block size="small" style="margin-top: 10px" @click="showMoreReleases">加载更多</van-button>

        <template v-if="tasks.length">
          <div class="m-section-title">下载任务（完成后可直接打开）</div>
          <div v-for="(t, idx) in tasks" :key="t.id" class="m-card">
            <div class="m-card-head">
              <span v-if="settings.config.showRowIndex" class="m-idx">{{ idx + 1 }}</span>
              <div class="m-card-title">
                <div class="t">{{ t.filename }}</div>
                <van-progress :percentage="t.percent" :status="t.status === 'error' ? 'exception' : t.percent >= 100 ? 'success' : ''" style="margin-top: 6px" />
                <div v-if="t.status === 'done' && t.path" class="m-sub">已保存到 {{ t.path }}</div>
                <div v-else-if="t.status === 'error' && t.error" class="m-sub">
                  失败：{{ t.error }}
                  <template v-if="t.loaded && t.size">（已下载 {{ formatSize(t.loaded) }} / {{ formatSize(t.size) }}）</template>
                </div>
              </div>
              <van-tag :type="t.status === 'done' ? 'success' : t.status === 'error' ? 'danger' : 'primary'">{{ taskStatusText(t) }}</van-tag>
            </div>
            <div class="m-actions">
              <template v-if="t.status === 'done'">
                <van-button v-if="t.uri" size="mini" type="primary" plain @click="openTask(t)">打开文件</van-button>
                <van-button v-if="t.uri && isTaskApk(t)" size="mini" type="success" @click="installTask(t)">立即安装</van-button>
                <van-button v-if="t.uri" size="mini" plain @click="shareTask(t)">分享</van-button>
                <van-button v-if="isAndroid" size="mini" plain @click="openDir">下载目录</van-button>
              </template>
              <van-button
                v-else-if="t.status === 'error' && t.url"
                size="mini"
                type="primary"
                @click="resumeTask(t)"
              >{{ t.loaded ? '继续下载' : '重新下载' }}</van-button>
              <van-button size="mini" type="danger" plain @click="removeTask(t)">删除</van-button>
            </div>
          </div>
        </template>

        <van-popup v-model:show="detailVisible" position="bottom" round :style="{ height: '86%' }">
          <div class="m-popup" v-if="detail">
            <div class="m-popup-title">{{ detail.tag_name }}</div>
            <pre class="m-code" style="max-height: 22vh">{{ detail.body || '（无描述）' }}</pre>
            <div class="m-section-title" style="margin-left: 0">附件（{{ detail.assets.length }}）</div>
            <van-cell v-for="a in detail.assets" :key="a.id" :title="a.name" :label="formatSize(a.size)">
              <template #value>
                <van-button size="mini" plain @click="openLink(a.browser_download_url, a.name)">链接</van-button>
                <van-button size="mini" plain @click="showQr(a.browser_download_url, a.name)">二维码</van-button>
                <van-button size="mini" type="primary" plain @click="downloadAsset(a)">下载</van-button>
              </template>
            </van-cell>
            <div class="m-actions">
              <van-button size="small" plain type="primary" @click="downloadSource(detail.zipball_url, detail.tag_name + '-source.zip')">源码ZIP</van-button>
              <van-button size="small" plain type="primary" @click="downloadSource(detail.tarball_url, detail.tag_name + '-source.tar.gz')">源码TAR.GZ</van-button>
            </div>
            <div class="m-link-list">
              <AcceleratedLink :url="detail.zipball_url" label="源码ZIP" kind="resource" compact />
              <AcceleratedLink :url="detail.tarball_url" label="源码TAR.GZ" kind="resource" compact />
            </div>
            <div v-for="t in tasks.slice(0, 3)" :key="'d' + t.id" style="margin-bottom: 8px">
              <div class="m-sub">{{ t.filename }}</div>
              <van-progress :percentage="t.percent" />
            </div>
            <van-button block style="margin-top: 10px" @click="detailVisible = false">关闭</van-button>
          </div>
        </van-popup>

        <van-popup v-model:show="doneVisible" round :style="{ width: '84%', maxWidth: '420px' }">
          <div class="m-popup">
            <div class="m-popup-title">下载完成</div>
            <div class="m-sub m-done-name">{{ doneFile.filename }}</div>
            <div class="m-sub m-done-path">已保存到 {{ doneFile.path }}</div>
            <div class="m-actions m-done-actions">
              <van-button v-if="doneFile.uri" size="small" type="primary" @click="openDone">打开文件</van-button>
              <van-button v-if="doneFile.uri && doneFile.isApk" size="small" type="success" @click="installDone">立即安装</van-button>
              <van-button v-if="isAndroid" size="small" plain @click="openDir">下载目录</van-button>
            </div>
            <van-button block style="margin-top: 12px" @click="doneVisible = false">关闭</van-button>
          </div>
        </van-popup>

        <van-popup v-model:show="formVisible" position="bottom" round>
          <div class="m-popup">
            <div class="m-popup-title">{{ editingId ? '编辑 Release' : '新建 Release' }}</div>
            <van-cell-group inset>
              <van-field v-model="form.tag_name" label="Tag标签" placeholder="v1.0.0" :disabled="!!editingId" required />
              <van-field v-model="form.target_commitish" label="目标分支" :placeholder="repo?.default_branch || 'main'" />
              <van-field v-model="form.name" label="标题" />
              <van-field v-model="form.body" label="描述" type="textarea" rows="4" />
              <van-cell title="测试版"><template #value><van-switch v-model="form.prerelease" size="20" /></template></van-cell>
              <van-cell title="草稿版"><template #value><van-switch v-model="form.draft" size="20" /></template></van-cell>
            </van-cell-group>
            <van-button block type="primary" style="margin-top: 14px" :loading="saving" @click="submitForm">{{ editingId ? '保存' : '创建' }}</van-button>
          </div>
        </van-popup>
      </template>
    </template>

    <!-- 桌面形态（Element Plus） -->
    <template v-else>
    <template v-if="ctx">
      <el-card shadow="never" class="mb14">
        <template #header>
          <div class="card-header">
            <span>Release 版本列表（{{ releases.length }}）</span>
            <div>
              <el-button type="primary" @click="openCreate">新建Release</el-button>
              <el-button @click="loadReleases">刷新</el-button>
            </div>
          </div>
        </template>
        <el-table :data="visibleReleases" border stripe v-loading="loading">
          <el-table-column v-if="settings.config.showRowIndex" type="index" label="#" width="55" />
          <el-table-column label="版本" min-width="180">
            <template #default="{ row }">
              <span class="mono">{{ row.tag_name }}</span>
              <span v-if="row.name && row.name !== row.tag_name" class="rel-name">（{{ row.name }}）</span>
            </template>
          </el-table-column>
          <el-table-column label="类型" width="120">
            <template #default="{ row }">
              <el-tag v-if="row.draft" size="small" type="info">草稿版</el-tag>
              <el-tag v-else-if="row.prerelease" size="small" type="warning">测试版</el-tag>
              <el-tag v-else size="small" type="success">正式版</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="附件数" width="90">
            <template #default="{ row }">{{ row.assets.length }}</template>
          </el-table-column>
          <el-table-column label="发布时间" width="170">
            <template #default="{ row }">{{ row.published_at ? new Date(row.published_at).toLocaleString() : '未发布' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="260">
            <template #default="{ row }">
              <el-button link type="primary" @click="openDetail(row)">详情/下载</el-button>
              <el-button link @click="openEdit(row)">编辑</el-button>
              <el-button link type="danger" @click="onDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div v-if="releasesHasMore" class="load-more">
          <el-button @click="showMoreReleases">加载更多</el-button>
        </div>
      </el-card>

      <el-card shadow="never">
        <template #header>下载任务（软件内闭环下载，进度可视化）</template>
        <el-table :data="tasks" border size="small" max-height="240">
          <el-table-column v-if="settings.config.showRowIndex" type="index" label="#" width="55" />
          <el-table-column prop="filename" label="文件" min-width="200" />
          <el-table-column label="进度" min-width="160">
            <template #default="{ row }">
              <el-progress :percentage="row.percent" :status="row.status === 'error' ? 'exception' : row.percent >= 100 ? 'success' : ''" />
            </template>
          </el-table-column>
          <el-table-column label="保存位置" min-width="200">
            <template #default="{ row }">
              <span v-if="row.status === 'done'">{{ row.path || '浏览器默认下载目录' }}</span>
              <span v-else-if="row.status === 'error'">{{ row.error || '下载失败' }}</span>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">{{ taskStatusText(row) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="250">
            <template #default="{ row }">
              <template v-if="row.status === 'done'">
                <el-button v-if="row.uri" link type="primary" @click="openTask(row)">打开</el-button>
                <el-button v-if="row.uri && isTaskApk(row)" link type="success" @click="installTask(row)">安装</el-button>
                <el-button v-if="row.uri" link @click="shareTask(row)">分享</el-button>
              </template>
              <el-button v-else-if="row.status === 'error' && row.url" link type="primary" @click="resumeTask(row)">
                {{ row.loaded ? '继续下载' : '重新下载' }}
              </el-button>
              <el-button link type="danger" @click="removeTask(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-empty v-if="tasks.length === 0" description="暂无下载任务" :image-size="60" />
      </el-card>
    </template>
    <el-empty v-else description="请先选择仓库" />

    <el-dialog v-model="formVisible" :title="editingId ? '编辑 Release' : '新建 Release'" width="560px">
      <el-form label-width="110px">
        <el-form-item label="Tag标签" required>
          <el-input v-model="form.tag_name" placeholder="v1.0.0" :disabled="!!editingId" />
        </el-form-item>
        <el-form-item label="目标分支/SHA">
          <el-input v-model="form.target_commitish" :placeholder="repo?.default_branch || 'main'" />
        </el-form-item>
        <el-form-item label="标题">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.body" type="textarea" :rows="4" />
        </el-form-item>
        <el-form-item label="测试版">
          <el-switch v-model="form.prerelease" />
        </el-form-item>
        <el-form-item label="草稿版">
          <el-switch v-model="form.draft" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitForm">{{ editingId ? '保存' : '创建' }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="detailVisible" :title="`版本详情 - ${detail?.tag_name || ''}`" width="680px" top="6vh">
      <template v-if="detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="Tag">{{ detail.tag_name }}</el-descriptions-item>
          <el-descriptions-item label="类型">
            {{ detail.draft ? '草稿版' : detail.prerelease ? '测试版' : '正式版' }}
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ new Date(detail.created_at).toLocaleString() }}</el-descriptions-item>
          <el-descriptions-item label="发布时间">{{ detail.published_at ? new Date(detail.published_at).toLocaleString() : '未发布' }}</el-descriptions-item>
        </el-descriptions>
        <div class="detail-body">
          <div class="sub-title">版本描述</div>
          <pre class="desc-pre">{{ detail.body || '（无描述）' }}</pre>
        </div>
        <div class="sub-title">打包资源（{{ detail.assets.length }}个附件）</div>
        <el-table :data="detail.assets" border size="small" max-height="220">
          <el-table-column prop="name" label="文件名" min-width="200" />
          <el-table-column label="大小" width="100">
            <template #default="{ row }">{{ formatSize(row.size) }}</template>
          </el-table-column>
          <el-table-column prop="download_count" label="下载次数" width="90" />
          <el-table-column label="操作" width="230">
            <template #default="{ row }">
              <el-button link @click="openLink(row.browser_download_url, row.name)">链接</el-button>
              <el-button link @click="showQr(row.browser_download_url, row.name)">二维码</el-button>
              <el-button link type="primary" @click="downloadAsset(row)">下载</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="source-btns">
          <span class="sub-title">源码包：</span>
          <el-button size="small" @click="downloadSource(detail.zipball_url, `${detail.tag_name}-source-code.zip`)">下载 Source code (zip)</el-button>
          <el-button size="small" @click="downloadSource(detail.tarball_url, `${detail.tag_name}-source-code.tar.gz`)">下载 Source code (tar.gz)</el-button>
          <el-button size="small" link type="primary" @click="openLink(detail.zipball_url, `${detail.tag_name} 源码 ZIP`)">ZIP链接</el-button>
          <el-button size="small" link type="primary" @click="openLink(detail.tarball_url, `${detail.tag_name} 源码 TAR.GZ`)">TAR链接</el-button>
        </div>
      </template>
    </el-dialog>
    </template>

    <el-dialog v-model="linkVisible" :title="linkTitle || '下载链接'" width="680px" top="10vh">
      <AcceleratedLink v-if="linkUrl" :url="linkUrl" kind="resource" qr-title="下载链接二维码" show-qr />
    </el-dialog>
    <QrDialog v-model="qrVisible" :text="qrText" :alt-text="qrAltText" :title="qrTitle" />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'ReleaseManage' })
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAccountStore } from '@/stores/useAccountStore'
import { useRepoStore } from '@/stores/useRepoStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useLogStore } from '@/stores/useLogStore'
import * as releaseApi from '@/api/githubRelease'
import type { Release, ReleaseAsset } from '@/api/githubRelease'
import QrDialog from '@/components/QrDialog.vue'
import AcceleratedLink from '@/components/AcceleratedLink.vue'
import { accelerateDisplayUrl } from '@/utils/githubAccelerator'
import {
  cancelNativeDownload,
  useIsMobile,
  isAndroidClient,
  openNativeFile,
  installNativeApk,
  openNativeDownloadDir,
  shareNativeFile,
  guessMimeByName,
  isApkFile,
  setNativeMessageHandler
} from '@/utils/platform'
import { saveDownload, listDownloads, removeDownload, removeDownloadPart } from '@/utils/db'
import { executeDownload, percentOf, saveBlob, isDownloadActive } from '@/utils/downloader'

interface DownloadTask {
  id: string
  filename: string
  percent: number
  status: 'downloading' | 'done' | 'error'
  /** 展示路径（Android 为保存位置，Web/Windows 为浏览器下载目录） */
  path?: string
  /** 可打开/分享的文件 Uri（仅 Android 原生下载产生） */
  uri?: string
  /** 文件大小（字节） */
  size?: number
  /** 失败原因 */
  error?: string
  /** 下载源地址（续传与「继续下载」需要） */
  url?: string
  /** 请求时使用的 Accept 头（Contents API 需 raw 媒体类型） */
  accept?: string
  /** 发起下载的账号（继续下载时取 PAT） */
  accountId?: string
  /** 已下载字节数 */
  loaded?: number
  /** 下载来源（本页均为 Release 资产，兼容「我的下载」还原的完整记录） */
  source?: 'artifact' | 'release' | 'file' | 'other'
  /** 所属仓库 full_name */
  repo?: string
  /** Release 标签 */
  releaseTag?: string
}

const accountStore = useAccountStore()
const repoStore = useRepoStore()
const settings = useSettingsStore()
const logStore = useLogStore()
const isMobile = useIsMobile()
const isAndroid = computed(() => isAndroidClient())
const route = useRoute()
const router = useRouter()

const ctx = computed(() => repoStore.currentOwnerName())
const repo = computed(() => repoStore.currentRepo)
const releases = ref<Release[]>([])
/** Release 版本列表分页显示：一次只展示一部分，点「加载更多」再追加（同提交历史列表交互） */
const RELEASE_PAGE = 30
const releaseVisible = ref(RELEASE_PAGE)
const visibleReleases = computed(() => releases.value.slice(0, releaseVisible.value))
const releasesHasMore = computed(() => releases.value.length > releaseVisible.value)
function showMoreReleases() {
  releaseVisible.value += RELEASE_PAGE
}
const loading = ref(false)
const saving = ref(false)

const formVisible = ref(false)
const editingId = ref<number | null>(null)
const form = reactive({
  tag_name: '',
  name: '',
  body: '',
  prerelease: false,
  draft: false,
  target_commitish: ''
})

const qrVisible = ref(false)
const qrText = ref('')
const qrAltText = ref('')
const qrTitle = ref('')
function showQr(text: string, title: string) {
  if (!text) return
  const effective = accelerateDisplayUrl(text, 'resource')
  qrText.value = effective
  qrAltText.value = effective !== text ? text : ''
  qrTitle.value = title
  qrVisible.value = true
}

const linkVisible = ref(false)
const linkUrl = ref('')
const linkTitle = ref('')
function openLink(url: string, title: string) {
  if (!url) return
  linkUrl.value = url
  linkTitle.value = title
  linkVisible.value = true
}

const detailVisible = ref(false)
const detail = ref<Release | null>(null)

const tasks = ref<DownloadTask[]>([])

/* 下载完成弹窗（移动端：明确告知保存位置并提供打开/安装入口） */
const doneVisible = ref(false)
const doneFile = reactive({ filename: '', path: '', uri: '', isApk: false })
function showDone(task: DownloadTask) {
  doneFile.filename = task.filename
  doneFile.path = task.path || ''
  doneFile.uri = task.uri || ''
  doneFile.isApk = isApkFile(task.filename)
  doneVisible.value = true
}

async function withPat() {
  return await accountStore.getPat(repoStore.currentAccountId)
}

async function loadReleases() {
  if (!ctx.value) return
  loading.value = true
  const pat = await withPat()
  const res = await releaseApi.listReleases(pat, ctx.value.owner, ctx.value.repo)
  loading.value = false
  if (res.code === 200) {
    releases.value = res.data || []
    releaseVisible.value = RELEASE_PAGE
  } else ElMessage.error(`Release加载失败：${res.msg}`)
}

function openCreate() {
  editingId.value = null
  form.tag_name = ''
  form.name = ''
  form.body = ''
  form.prerelease = false
  form.draft = false
  form.target_commitish = ''
  formVisible.value = true
}

function openEdit(row: Release) {
  editingId.value = row.id
  form.tag_name = row.tag_name
  form.name = row.name || ''
  form.body = row.body || ''
  form.prerelease = row.prerelease
  form.draft = row.draft
  form.target_commitish = ''
  formVisible.value = true
}

async function submitForm() {
  if (!ctx.value) return
  if (!editingId.value && !form.tag_name.trim()) {
    ElMessage.warning('请输入Tag标签')
    return
  }
  saving.value = true
  const pat = await withPat()
  const payload = {
    tag_name: form.tag_name.trim(),
    name: form.name.trim() || undefined,
    body: form.body || undefined,
    prerelease: form.prerelease,
    draft: form.draft,
    target_commitish: form.target_commitish.trim() || repo.value?.default_branch || undefined
  }
  const res = editingId.value
    ? await releaseApi.updateRelease(pat, ctx.value.owner, ctx.value.repo, editingId.value, {
        name: payload.name,
        body: payload.body,
        prerelease: payload.prerelease,
        draft: payload.draft
      })
    : await releaseApi.createRelease(pat, ctx.value.owner, ctx.value.repo, payload)
  saving.value = false
  if (res.code === 200 || res.code === 201) {
    ElMessage.success(editingId.value ? 'Release已更新' : 'Release已创建')
    logStore.write({
      module: 'release',
      action: editingId.value ? '编辑Release' : '新建Release',
      detail: `${ctx.value.owner}/${ctx.value.repo} ${form.tag_name}`,
      level: 'success'
    })
    formVisible.value = false
    loadReleases()
  } else {
    ElMessage.error(`操作失败：${res.msg}`)
  }
}

async function onDelete(row: Release) {
  if (!ctx.value) return
  try {
    await ElMessageBox.confirm(
      `高危操作：确认删除 Release「${row.tag_name}」及其全部打包附件？不可恢复。`,
      '删除Release',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  const pat = await withPat()
  const res = await releaseApi.deleteRelease(pat, ctx.value.owner, ctx.value.repo, row.id)
  if (res.code === 204 || res.code === 200) {
    ElMessage.success('Release已删除')
    await logStore.write({ module: 'release', action: '删除Release', detail: `${row.tag_name}`, level: 'warning' })
    loadReleases()
  } else {
    ElMessage.error(`删除失败：${res.msg}`)
  }
}

async function openDetail(row: Release) {
  if (!ctx.value) return
  const pat = await withPat()
  const res = await releaseApi.getReleaseDetail(pat, ctx.value.owner, ctx.value.repo, row.id)
  detail.value = res.code === 200 && res.data ? res.data : row
  detailVisible.value = true
}

/* ---------- 软件内下载闭环（进度可视化 + 断点续传：Android 原生分片 / Web·Windows Range 分片） ---------- */

function formatSize(size?: number): string {
  if (!size || size <= 0) return '-'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(2)} MB`
}

function taskStatusText(t: DownloadTask) {
  if (t.status === 'done') return '已完成'
  if (t.status === 'error') return '失败'
  return '下载中'
}

const aborters = new Map<string, AbortController>()

/** 新建下载任务 */
async function startDownload(url: string, filename: string, totalHint: number) {
  const pat = await withPat()
  if (!pat) return
  const task = reactive<DownloadTask>({
    id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    url,
    accept: 'application/octet-stream',
    accountId: repoStore.currentAccountId,
    filename,
    percent: 0,
    status: 'downloading',
    size: totalHint || 0,
    source: 'release',
    repo: ctx.value ? `${ctx.value.owner}/${ctx.value.repo}` : undefined,
    releaseTag: detail.value?.tag_name
  })
  tasks.value.unshift(task)
  saveTask(task)
  await runDownload(task, pat)
}

/** 继续下载：复用同一个任务 id，原生/分片存储据此找回上次的半成品 */
async function resumeTask(task: DownloadTask) {
  if (!task.url || task.status === 'downloading') return
  const pat = await withPat()
  if (!pat) return
  await runDownload(task, pat)
}

async function runDownload(task: DownloadTask, pat: string) {
  if (!task.url) return
  task.status = 'downloading'
  task.error = undefined
  saveTask(task)
  // 下载期间任务可能被用户删除（取消），回调据此决定是否回写
  const alive = () => tasks.value.some(t => t.id === task.id)
  // Web/Windows 下载可取消：控制器挂在任务 id 上，removeTask 时 abort
  const controller = new AbortController()
  aborters.set(task.id, controller)

  await executeDownload(
    {
      id: task.id,
      url: task.url,
      filename: task.filename,
      accept: task.accept,
      size: task.size,
      accountId: task.accountId,
      signal: controller.signal
    },
    pat,
    {
      onProgress: (loaded, _total, percent) => {
        task.loaded = loaded
        task.percent = percent
      },
      onDone: info => {
        if (!alive()) return
        if (info.blob) {
          saveBlob(info.blob, task.filename)
          task.path = '浏览器默认下载目录'
        } else if (info.path) {
          task.path = info.path
          task.uri = info.uri
        }
        task.percent = 100
        task.status = 'done'
        saveTask(task)
        if (info.path) showDone(task)
        ElMessage.success(
          info.path ? `${task.filename} 下载完成，已保存到 ${info.path}` : `${task.filename} 下载完成（全程软件内闭环）`
        )
        logStore.write({
          module: 'release',
          action: '下载资源',
          detail: info.path
            ? `${task.filename} 下载完成（软件内，保存到 ${info.path}）`
            : `${task.filename} 下载完成`,
          level: 'success'
        })
      },
      onError: (msg, partial) => {
        if (!alive()) {
          // 任务已删除：把执行器刚存下的分片一并清掉，避免留下孤儿数据
          void removeDownloadPart(task.id)
          return
        }
        if (partial) {
          task.loaded = partial.loaded
          task.percent = percentOf(partial.loaded, partial.total, task.size)
        }
        task.status = 'error'
        task.error = msg
        saveTask(task)
        ElMessage.error(`下载失败：${msg}`)
        logStore.write({
          module: 'release',
          action: '下载资源',
          detail: `${task.filename} 下载失败：${msg}`,
          level: 'error'
        })
      }
    }
  )
  aborters.delete(task.id)
}

/* ---------- 下载结果的打开 / 安装 / 分享 ---------- */

function isTaskApk(t: DownloadTask): boolean {
  return isApkFile(t.filename)
}

function openUri(uri: string) {
  if (openNativeFile(uri)) return
  ElMessage.info('当前环境不支持直接打开，请在系统下载目录查看')
}

function openTask(t: DownloadTask) {
  if (!t.uri) {
    ElMessage.info('该记录没有文件地址，请到系统下载目录查看')
    return
  }
  openUri(t.uri)
}

function installTask(t: DownloadTask) {
  if (!t.uri) {
    ElMessage.info('该记录没有文件地址，请到系统下载目录查看')
    return
  }
  if (!installNativeApk(t.uri)) ElMessage.info('当前环境不支持直接安装')
}

function shareTask(t: DownloadTask) {
  if (!t.uri) return
  if (!shareNativeFile(t.uri, guessMimeByName(t.filename))) ElMessage.info('当前环境不支持分享')
}

function openDone() {
  if (doneFile.uri) openUri(doneFile.uri)
}

function installDone() {
  if (doneFile.uri && !installNativeApk(doneFile.uri)) ElMessage.info('当前环境不支持直接安装')
}

function openDir() {
  if (!openNativeDownloadDir()) ElMessage.info('请到系统文件管理的下载目录查看')
}

async function downloadAsset(asset: ReleaseAsset) {
  await startDownload(asset.url, asset.name, asset.size)
}

async function downloadSource(url: string, filename: string) {
  await startDownload(url, filename, 0)
}

/* ---------- 下载任务持久化（IndexedDB via utils/db） ---------- */
function saveTask(task: DownloadTask) {
  saveDownload({
    id: task.id,
    filename: task.filename,
    percent: task.percent,
    status: task.status,
    path: task.path,
    uri: task.uri,
    size: task.size,
    error: task.error,
    url: task.url,
    accept: task.accept,
    accountId: task.accountId,
    loaded: task.loaded,
    source: task.source,
    repo: task.repo,
    releaseTag: task.releaseTag
  })
}

async function loadTasks() {
  // 刷新/重启后遗留的「下载中」按中断处理（本会话仍在跑的不动），带 url 的可一键继续
  tasks.value = (await listDownloads()).map(t =>
    t.status === 'downloading' && !isDownloadActive(t.id)
      ? { ...t, status: 'error' as const, error: t.error || (t.url ? '已中断，可继续下载' : '已中断') }
      : { ...t }
  )
}

async function removeTask(t: DownloadTask) {
  if (t.status === 'downloading') {
    cancelNativeDownload(t.id)
    // Web/Windows 正在进行的分片下载：中止请求并丢弃分片
    aborters.get(t.id)?.abort()
    aborters.delete(t.id)
  }
  tasks.value = tasks.value.filter(x => x.id !== t.id)
  await removeDownload(t.id)
  ElMessage.success('下载任务已删除')
}

watch(() => [repoStore.currentRepoFullName, repoStore.currentRepo?.id, accountStore.activeId], loadReleases)

/* ---------- 深链：/release?tag=X 自动打开版本详情（「打开链接」入口使用） ---------- */
let deepTagConsumed = false
async function handleTagQuery() {
  const v = String(route.query.tag || '')
  if (!v) {
    deepTagConsumed = false
    return
  }
  if (deepTagConsumed || !ctx.value) return
  deepTagConsumed = true
  router.replace({ query: {} }).catch(() => {})
  await nextTick()
  const c = ctx.value
  const pat = await withPat()
  const res = await releaseApi.getReleaseByTag(pat, c.owner, c.repo, v)
  if (res.code === 200 && res.data) openDetail(res.data)
  else ElMessage.error(`Release获取失败：${res.msg}`)
}
watch(() => route.query.tag, handleTagQuery)
onMounted(() => {
  loadReleases()
  loadTasks()
  setNativeMessageHandler(msg => ElMessage.warning(msg))
  handleTagQuery()
})
onBeforeUnmount(() => setNativeMessageHandler(null))
</script>

<style scoped>
.mb14 {
  margin-bottom: 14px;
}
.load-more {
  margin-top: 12px;
  text-align: center;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.mono {
  font-family: Consolas, monospace;
  font-weight: 600;
}
.rel-name {
  color: var(--text-secondary);
  font-size: 12px;
}
.m-link-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}
.sub-title {
  font-weight: 600;
  margin: 12px 0 8px;
}
.desc-pre {
  background: var(--bg-page);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 10px;
  max-height: 160px;
  overflow: auto;
  white-space: pre-wrap;
  font-size: 12px;
}
.source-btns {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.m-done-popup {
  width: 84%;
  max-width: 420px;
}
.m-done-name {
  white-space: normal;
  word-break: break-all;
  text-align: center;
  color: var(--text-main);
  font-size: 13px;
}
.m-done-path {
  white-space: normal;
  word-break: break-all;
  text-align: center;
  margin-top: 8px;
}
.m-done-actions {
  justify-content: center;
  margin-top: 16px;
}
</style>
