/**
 * GitGreen Windows 客户端（Electron 主进程）
 * 包含全部远程功能 + 本地Git能力（NodeJS 子进程调用 Git）
 */
const { app, BrowserWindow, ipcMain, protocol, net, session, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')
const { pathToFileURL } = require('url')

const DIST_DIR = path.join(__dirname, '..', 'dist')

/** 通过 NodeJS 子进程调用本地 git 命令 */
function runGit(args, cwd) {
  return new Promise(resolve => {
    const child = spawn('git', args, cwd ? { cwd } : {})
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', d => (stdout += String(d)))
    child.stderr.on('data', d => (stderr += String(d)))
    child.on('close', code => resolve({ code, stdout, stderr }))
    child.on('error', err => resolve({ code: -1, stdout, stderr: String(err && err.message ? err.message : err) }))
  })
}

ipcMain.handle('git:exec', async (_event, payload) => {
  const args = Array.isArray(payload && payload.args) ? payload.args : []
  const cwd = payload && payload.cwd ? String(payload.cwd) : undefined
  return await runGit(args, cwd)
})

/* 备份文件保存 / 打开 / 目录选择 / 系统信息 */
ipcMain.handle('fs:saveFile', async (event, payload) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: payload.defaultPath || 'gitgreen-backup.json',
    filters: [{ name: 'JSON 备份', extensions: ['json'] }]
  })
  if (canceled || !filePath) return null
  fs.writeFileSync(filePath, String(payload.content || ''), 'utf-8')
  return filePath
})

ipcMain.handle('fs:openFile', async event => {
  const win = BrowserWindow.fromWebContents(event.sender)
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
    properties: ['openFile']
  })
  if (canceled || filePaths.length === 0) return null
  return { name: path.basename(filePaths[0]), content: fs.readFileSync(filePaths[0], 'utf-8') }
})

ipcMain.handle('fs:pickDirectory', async event => {
  const win = BrowserWindow.fromWebContents(event.sender)
  const { canceled, filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
  return canceled || filePaths.length === 0 ? null : filePaths[0]
})

ipcMain.handle('system:getInfo', () => ({
  platform: process.platform,
  versions: process.versions
}))

/** 当前启用的公共 GitHub 加速镜像主机（由渲染进程同步，用于 CORS 响应头注入） */
let acceleratorHosts = new Set()
ipcMain.handle('accelerator:setHosts', (_event, hosts) => {
  const next = new Set()
  if (Array.isArray(hosts)) {
    for (const h of hosts) {
      const host = String(h || '').trim().toLowerCase()
      if (host && /^[a-z0-9.-]+$/.test(host)) next.add(host)
    }
  }
  acceleratorHosts = next
  return true
})

// 注册特权 scheme：ES Module / fetch / 安全上下文（crypto.subtle 需要安全上下文）
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'gitgreen',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
])

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#009458',
    title: 'GitGreen',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    win.loadURL(devUrl)
  } else {
    win.loadURL('gitgreen://app/index.html')
  }
}

app.whenReady().then(() => {
  // Windows客户端「无跨域限制」：为GitHub/公共加速镜像注入 CORS 响应头
  // 注意：
  //  1) 目标域若已自带 Access-Control-Allow-Origin（如 Actions 日志所在的
  //     *.blob.core.windows.net 存储会返回自身的 "*"），则禁止再注入，
  //     否则 Electron 会与原有响应头合并成多值 "*, *"，触发 CORS 拦截。
  //  2) api.github.com 的二进制下载响应（octet-stream / Range 206）不带任何 CORS 头，
  //     预检白名单里也没有 Range；这里补 ACAO 与 Range，Windows 客户端才能正常下载并断点续传。
  //  3) 公共加速镜像需要额外补 CORS 预检头（Authorization/Range 等），否则渲染进程请求会被浏览器拦截。
  const GITHUB_CORS_ASSET_SUFFIXES = ['.githubusercontent.com', '.blob.core.windows.net']
  const GITHUB_CORS_ASSET_HOSTS = new Set([
    'release-assets.githubusercontent.com',
    'objects.githubusercontent.com',
    'codeload.github.com'
  ])

  const registerCorsHeaders = () => {
    session.defaultSession.webRequest.onHeadersReceived(
      { urls: ['https://*/*'] },
      (details, callback) => {
        let host = ''
        try {
          host = new URL(details.url).hostname.toLowerCase()
        } catch {
          return callback({})
        }
        const isApi = host === 'api.github.com'
        const isMirror = acceleratorHosts.has(host)
        const isAsset =
          GITHUB_CORS_ASSET_HOSTS.has(host) ||
          GITHUB_CORS_ASSET_SUFFIXES.some(suffix => host.endsWith(suffix))
        if (!isApi && !isMirror && !isAsset) return callback({})

        const headers = details.responseHeaders || {}
        const merged = { ...headers }
        const findHeader = name =>
          Object.keys(merged).find(k => k.toLowerCase() === name.toLowerCase())

        const ensureCorsHeaders = allowList => {
          if (!findHeader('access-control-allow-origin')) {
            merged['access-control-allow-origin'] = ['*']
          }
          const allowKey = findHeader('access-control-allow-headers')
          const raw = allowKey ? merged[allowKey] : undefined
          const existing = Array.isArray(raw) ? raw.join(', ') : String(raw || '')
          const required = allowList
          const missing = required.filter(
            h => !new RegExp(`(^|,)\\s*${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(,|$)`, 'i').test(existing)
          )
          if (missing.length > 0) {
            const value = missing.reduce((acc, h) => (acc ? `${acc}, ${h}` : h), existing)
            if (allowKey) merged[allowKey] = [value]
            else merged['access-control-allow-headers'] = [value]
          }
          const methodsKey = findHeader('access-control-allow-methods')
          if (!methodsKey) merged['access-control-allow-methods'] = ['GET, POST, PUT, PATCH, DELETE, OPTIONS']
          const exposeKey = findHeader('access-control-expose-headers')
          if (!exposeKey) {
            merged['access-control-expose-headers'] = ['Content-Range, Content-Length, Content-Disposition, Accept-Ranges, ETag']
          }
        }

        // --- GitHub API：预检白名单补 Range，响应补 ACAO，Windows 客户端才能分片断点续传 ---
        if (isApi) {
          ensureCorsHeaders(['Authorization', 'Range', 'If-Range', 'Accept', 'Content-Type'])
          return callback({ responseHeaders: merged })
        }

        // --- 公共加速镜像：补齐全量 CORS 头（含携带 Authorization 的预检） ---
        if (isMirror) {
          ensureCorsHeaders(['Authorization', 'Range', 'If-Range', 'Accept', 'Content-Type', 'X-Requested-With'])
          return callback({ responseHeaders: merged })
        }

        // --- 资产域：沿用原有注入逻辑 ---
        const hasCorsOrigin = findHeader('access-control-allow-origin')
        if (hasCorsOrigin) {
          return callback({ responseHeaders: merged })
        }
        merged['access-control-allow-origin'] = ['*']
        merged['access-control-allow-headers'] = ['*']
        callback({ responseHeaders: merged })
      }
    )
  }
  registerCorsHeaders()

  protocol.handle('gitgreen', request => {
    let urlPath = decodeURIComponent(new URL(request.url).pathname)
    if (!urlPath || urlPath === '/') urlPath = '/index.html'
    const filePath = path.join(DIST_DIR, urlPath)
    if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath)) {
      return new Response('Not Found', { status: 404 })
    }
    return net.fetch(pathToFileURL(filePath).toString())
  })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
