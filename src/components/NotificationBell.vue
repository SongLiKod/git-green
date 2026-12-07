<template>
  <div class="notify-bell">
    <el-badge :value="notifyStore.unreadCount" :hidden="notifyStore.unreadCount === 0" :max="99" :offset="[2, 2]">
      <div class="notify-btn" title="项目动态通知" @click="open">
        <el-icon :size="18"><Bell /></el-icon>
      </div>
    </el-badge>

    <!-- 桌面端：右侧抽屉 -->
    <el-drawer v-if="!isMobile" v-model="visible" title="项目动态" size="390px" append-to-body>
      <div class="notice-toolbar">
        <span class="notice-summary">
          {{ notifyStore.unreadCount > 0 ? `${notifyStore.unreadCount} 条未读` : '暂无未读通知' }}
        </span>
        <div class="notice-actions">
          <el-button link :loading="notifyStore.checking" @click="check">立即检查</el-button>
          <el-button link :disabled="notifyStore.unreadCount === 0" @click="markAll">全部已读</el-button>
          <el-button link type="danger" :disabled="notifyStore.notices.length === 0" @click="clear">清空</el-button>
        </div>
      </div>
      <div v-if="notifyStore.notices.length === 0" class="notice-empty">
        <el-empty description="暂无通知。有人收藏或 Fork 你的项目时，会在这里提醒你。" :image-size="72" />
      </div>
      <div v-else class="notice-list">
        <div
          v-for="n in notifyStore.notices"
          :key="n.id"
          class="notice-item"
          :class="{ unread: !n.read }"
          @click="onOpen(n.id)"
        >
          <div class="notice-avatar">
            <img v-if="n.avatar" :src="n.avatar" alt="" />
            <el-icon v-else :size="16">
              <StarFilled v-if="n.type === 'star'" />
              <Share v-else />
            </el-icon>
          </div>
          <div class="notice-main">
            <div class="notice-text">
              <b>{{ n.actor || '有人' }}</b>
              <template v-if="n.type === 'star'"> 收藏了 </template>
              <template v-else> Fork 了 </template>
              <b>{{ n.repo }}</b>
              <template v-if="n.type === 'fork' && n.target">，新仓库：{{ n.target }}</template>
            </div>
            <div class="notice-time">{{ formatTime(n.time) }}</div>
          </div>
          <span v-if="!n.read" class="notice-dot" />
        </div>
      </div>
    </el-drawer>

    <!-- 移动端：底部弹层 -->
    <van-popup v-else v-model:show="visible" position="bottom" round :style="{ height: '72%' }">
      <div class="notice-popup">
        <div class="notice-popup-head">
          <div class="notice-popup-title">项目动态</div>
          <div class="notice-popup-sub">
            {{ notifyStore.unreadCount > 0 ? `${notifyStore.unreadCount} 条未读` : '暂无未读通知' }}
          </div>
        </div>
        <div class="notice-actions notice-actions--mobile">
          <van-button size="small" plain :loading="notifyStore.checking" @click="check">检查</van-button>
          <van-button size="small" plain :disabled="notifyStore.unreadCount === 0" @click="markAll">全部已读</van-button>
          <van-button size="small" type="danger" plain :disabled="notifyStore.notices.length === 0" @click="clear">清空</van-button>
        </div>
        <div class="notice-list notice-list--mobile">
          <van-empty v-if="notifyStore.notices.length === 0" description="暂无通知，有人收藏或 Fork 你的项目时会提醒你" />
          <div
            v-for="n in notifyStore.notices"
            :key="n.id"
            class="notice-item"
            :class="{ unread: !n.read }"
            @click="onOpen(n.id)"
          >
            <div class="notice-avatar">
              <img v-if="n.avatar" :src="n.avatar" alt="" />
              <van-icon v-else :name="n.type === 'star' ? 'star' : 'share-o'" />
            </div>
            <div class="notice-main">
              <div class="notice-text">
                <b>{{ n.actor || '有人' }}</b>
                <template v-if="n.type === 'star'"> 收藏了 </template>
                <template v-else> Fork 了 </template>
                <b>{{ n.repo }}</b>
                <template v-if="n.type === 'fork' && n.target">，新仓库：{{ n.target }}</template>
              </div>
              <div class="notice-time">{{ formatTime(n.time) }}</div>
            </div>
            <span v-if="!n.read" class="notice-dot" />
          </div>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Bell, StarFilled, Share } from '@element-plus/icons-vue'
import { useNotifyStore } from '@/stores/useNotifyStore'
import { useIsMobile } from '@/utils/platform'

const notifyStore = useNotifyStore()
const isMobile = useIsMobile()
const visible = ref(false)

function formatTime(time: number): string {
  const diff = Date.now() - time
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
  return new Date(time).toLocaleString()
}

async function open() {
  visible.value = true
  notifyStore.requestSystemPermission()
  await notifyStore.load()
}

async function check() {
  const before = notifyStore.unreadCount
  await notifyStore.checkNow()
  if (notifyStore.unreadCount === before) ElMessage.info('暂无新的收藏或 Fork')
}

async function markAll() {
  await notifyStore.markAllRead()
}

async function clear() {
  await notifyStore.clearAll()
}

async function onOpen(id: string) {
  await notifyStore.markRead(id)
}

onMounted(() => {
  notifyStore.load()
})
</script>

<style scoped>
.notify-bell {
  display: inline-flex;
  align-items: center;
}
.notify-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  cursor: pointer;
  color: var(--text-secondary);
}
.notify-btn:hover {
  background: rgba(0, 148, 88, 0.1);
  color: var(--color-primary);
}
.notice-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: 6px;
}
.notice-summary {
  font-size: 13px;
  color: var(--text-secondary);
}
.notice-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
}
.notice-actions--mobile {
  padding: 0 16px 10px;
  justify-content: flex-end;
}
.notice-list {
  display: flex;
  flex-direction: column;
}
.notice-list--mobile {
  overflow: auto;
  max-height: calc(72vh - 130px);
  padding-bottom: 12px;
}
.notice-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 4px;
  border-bottom: 1px solid var(--border-color);
  cursor: pointer;
  border-radius: 6px;
}
.notice-item:hover {
  background: var(--bg-page);
}
.notice-item.unread {
  background: rgba(0, 148, 88, 0.06);
}
.notice-avatar {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-page);
  color: var(--color-primary);
}
.notice-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.notice-main {
  flex: 1;
  min-width: 0;
}
.notice-text {
  font-size: 13px;
  line-height: 1.55;
  color: var(--text-main);
  word-break: break-word;
}
.notice-text b {
  color: var(--color-primary);
  font-weight: 600;
}
.notice-time {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 3px;
}
.notice-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-primary);
  margin-top: 7px;
}
.notice-empty {
  padding: 20px 0;
}
.notice-popup {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.notice-popup-head {
  padding: 18px 16px 10px;
  text-align: center;
}
.notice-popup-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-main);
}
.notice-popup-sub {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 3px;
}
</style>
