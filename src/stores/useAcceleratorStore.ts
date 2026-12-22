/**
 * GitHub 公共加速状态：配置持久化 + 同步 Electron 端镜像主机白名单
 */
import { defineStore } from 'pinia'
import { computed } from 'vue'
import {
  acceleratorConfig,
  loadAcceleratorConfig,
  setAcceleratorConfig,
  resetAcceleratorConfig,
  getActiveMirror,
  getAcceleratorHosts,
  syncElectronAcceleratorHosts,
  type AcceleratorConfig
} from '@/utils/githubAccelerator'
import { GITHUB_MIRROR_PRESETS } from '@/config/githubMirrors'

export const useAcceleratorStore = defineStore('accelerator', () => {
  const config = computed(() => acceleratorConfig.value)
  const activeMirror = computed(() => getActiveMirror(acceleratorConfig.value))
  const enabled = computed(() => !!activeMirror.value)
  const mirrors = GITHUB_MIRROR_PRESETS

  async function syncPlatformHosts() {
    await syncElectronAcceleratorHosts()
  }

  async function init() {
    acceleratorConfig.value = loadAcceleratorConfig()
    await syncPlatformHosts()
  }

  async function update(patch: Partial<AcceleratorConfig>) {
    const next = setAcceleratorConfig(patch)
    await syncPlatformHosts()
    return next
  }

  async function reset() {
    resetAcceleratorConfig()
    await syncPlatformHosts()
  }

  return {
    config,
    activeMirror,
    enabled,
    mirrors,
    init,
    update,
    reset,
    syncPlatformHosts,
    getAcceleratorHosts
  }
})
