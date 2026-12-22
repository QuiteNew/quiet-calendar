import { join } from 'node:path'
import {
  BrowserWindow,
  Menu,
  app,
  ipcMain,
  net,
  protocol,
  screen,
  session,
  shell,
} from 'electron'
import { APP_ORIGIN, pageServer, syncAddress } from './page.ts'
import { SMALLEST, readPlace, savePlace } from './windowPlace.ts'

/** As long as the page itself waits for a sync; see src/sync/api.ts. */
const SYNC_TIMEOUT_MS = 20_000
/** What the page may ask the system for. */
const ALLOWED = ['notifications', 'persistent-storage']

const root = join(import.meta.dirname, '..')
let window: BrowserWindow | null = null

app.setName('Quiet Calendar')
// Windows shows notifications only for an app it can name.
app.setAppUserModelId('app.quietcalendar')

// A secure address of the app's own, so the page gets everything a website
// on https would: storage of its own, notifications and the rest.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
])

const isOwnPage = (url: string | undefined) =>
  !!url && (url === APP_ORIGIN || url.startsWith(`${APP_ORIGIN}/`))

/** Opens a link in the browser; the window only ever shows the app. */
function openOutside(url: string) {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
}

function createWindow() {
  const placeFile = join(app.getPath('userData'), 'window.json')
  const { maximized, ...place } = readPlace(
    placeFile,
    screen.getAllDisplays().map((d) => d.workArea),
  )
  const created = new BrowserWindow({
    ...place,
    minWidth: SMALLEST.width,
    minHeight: SMALLEST.height,
    title: 'Quiet Calendar',
    icon: join(root, 'dist/icons/icon-512.png'),
    show: false,
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs') },
  })
  window = created
  // The menu only holds the usual keys, such as Ctrl and + for larger text.
  created.setMenuBarVisibility(false)
  created.once('ready-to-show', () => {
    if (maximized) created.maximize()
    created.show()
  })
  created.on('close', () => {
    savePlace(placeFile, {
      ...created.getNormalBounds(),
      maximized: created.isMaximized(),
    })
  })
  created.on('closed', () => {
    window = null
  })
  created.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url)
    return { action: 'deny' }
  })
  created.webContents.on('will-navigate', (event) => {
    if (isOwnPage(event.url)) return
    event.preventDefault()
    openOutside(event.url)
  })
  void created.loadURL(`${APP_ORIGIN}/`)
}

/** Brings the window to the front. */
function showWindow() {
  if (!window) return createWindow()
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

ipcMain.handle('sync', async (event, serverUrl, token, body) => {
  const address = syncAddress(serverUrl)
  if (!isOwnPage(event.senderFrame?.url) || !address) {
    throw new Error('Not a sync request.')
  }
  const res = await net.fetch(address, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: String(body),
    signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
  })
  return { status: res.status, body: await res.text() }
})

// Two copies would keep the same calendar in the same place: opening the app
// again shows the one already running.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'editMenu' },
        {
          label: 'View',
          submenu: [
            { role: 'reload' },
            { role: 'resetZoom' },
            { role: 'zoomIn' },
            { role: 'zoomOut' },
            { role: 'togglefullscreen' },
            ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }]),
          ],
        },
        { role: 'windowMenu' },
      ]),
    )
    protocol.handle('app', pageServer(join(root, 'dist')))
    session.defaultSession.setPermissionRequestHandler((_page, what, answer) =>
      answer(ALLOWED.includes(what)),
    )
    session.defaultSession.setPermissionCheckHandler((_page, what) =>
      ALLOWED.includes(what),
    )
    createWindow()
  })
}
