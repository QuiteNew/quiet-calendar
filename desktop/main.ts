import { join } from 'node:path'
import {
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  app,
  ipcMain,
  net,
  protocol,
  screen,
  session,
  shell,
} from 'electron'
import type { Pressed, Shown } from '../src/notifications/habitNote.ts'
import { readChoices, saveChoices } from './choices.ts'
import { copiesIn, copyName, isCopyDue, saveCopy } from './copies.ts'
import { givenFile } from './givenFile.ts'
import { APP_ORIGIN, pageServer, syncAddress } from './page.ts'
import { noteId, toast, whatWasPressed } from './pressed.ts'
import { waitAfterCrash } from './restarts.ts'
import { SMALLEST, readPlace, savePlace } from './windowPlace.ts'

/** As long as the page itself waits for a sync; see src/sync/api.ts. */
const SYNC_TIMEOUT_MS = 20_000
/** What the page may ask the system for. */
const ALLOWED = ['notifications', 'persistent-storage']

/** Given when the app starts with the computer: only the tray icon shows. */
const HIDDEN = '--hidden'
/** Given by Windows when it starts the app for a pressed notification. */
const FOR_NOTIFICATION = '-Embedding'

const root = join(import.meta.dirname, '..')
const icon = join(import.meta.dirname, 'icon.ico')
let window: BrowserWindow | null = null
/** Kept here, as an icon nothing refers to disappears from the tray. */
let tray: Tray | null = null
/** A file the app was opened with, until the page takes it. */
let given: ReturnType<typeof givenFile> = null
/** What was pressed on notifications, until the page takes it. */
const pressed: Pressed[] = []
/** Set once the app is really on its way out, rather than to the tray. */
let quitting = false

// Names the folder its data is in too, so one run from the sources keeps to
// its own and never writes to the installed app's calendar.
app.setName(app.isPackaged ? 'Quiet Calendar' : 'Quiet Calendar (sources)')
// Windows shows notifications only for an app it can name, and takes the icon
// in the taskbar from whichever shortcut has that name. Run from the sources,
// Electron makes such a shortcut to itself, with its own icon, so that one
// goes by another name than the installed app.
app.setAppUserModelId(
  app.isPackaged ? 'app.quietcalendar' : 'app.quietcalendar.sources',
)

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

const choicesFile = () => join(app.getPath('userData'), 'choices.json')
const copiesFolder = () => join(app.getPath('userData'), 'copies')

function createWindow({ hidden = false } = {}) {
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
    icon,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      // The page looks for due reminders, also while its window is closed.
      backgroundThrottling: false,
    },
  })
  window = created
  // The menu only holds the usual keys, such as Ctrl and + for larger text.
  created.setMenuBarVisibility(false)
  // Maximizing also shows the window, so that waits for the first time it is
  // opened.
  if (maximized) created.once('show', () => created.maximize())
  if (!hidden) created.once('ready-to-show', () => created.show())
  // Windows is shutting down or signing out: don't hold it up.
  created.on('query-session-end', () => {
    quitting = true
  })
  created.on('close', (event) => {
    savePlace(placeFile, {
      ...created.getNormalBounds(),
      // Never opened yet, it is still as it was left.
      maximized: created.isMaximized() || (maximized && !opened),
    })
    if (quitting || !readChoices(choicesFile()).keepRunning) return
    event.preventDefault()
    created.hide()
    sayItKeepsRunning()
  })
  let opened = false
  created.once('show', () => {
    opened = true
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
  startAgainAfterCrashes(created)
  void created.loadURL(`${APP_ORIGIN}/`)
}

/**
 * The page is what looks for due reminders. Should it crash with the window
 * closed, nothing would show that they stopped, so it is started again; the
 * ones that came due meanwhile show then.
 */
function startAgainAfterCrashes(created: BrowserWindow) {
  let crashes: number[] = []
  created.webContents.on('render-process-gone', (_event, { reason }) => {
    if (quitting || reason === 'clean-exit') return
    console.warn('The page stopped:', reason)
    const now = Date.now()
    crashes = [...crashes.slice(-9), now]
    setTimeout(() => reviveIfCrashed(created), waitAfterCrash(crashes, now))
  })
}

function reviveIfCrashed(created: BrowserWindow) {
  if (created.isDestroyed() || !created.webContents.isCrashed()) return
  created.webContents.reload()
}

/** Said once, or closing the window would look like the end of the app. */
function sayItKeepsRunning() {
  const choices = readChoices(choicesFile())
  if (choices.toldAboutTray) return
  saveChoices(choicesFile(), { ...choices, toldAboutTray: true })
  const note = new Notification({
    title: 'Quiet Calendar is still running',
    body: 'Reminders keep arriving. Quit it from its icon by the clock, or change this in Settings.',
  })
  note.on('click', showWindow)
  note.show()
}

function createTray() {
  tray = new Tray(icon)
  tray.setToolTip('Quiet Calendar')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Quiet Calendar', click: showWindow },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  )
  tray.on('click', showWindow)
}

/** What Settings shows. Run from the sources, there is no app to start. */
function currentChoices() {
  const { keepRunning, dailyCopy } = readChoices(choicesFile())
  return {
    keepRunning,
    dailyCopy,
    lastCopy: copiesIn(copiesFolder())[0] ?? null,
    startAtLogin: app.isPackaged
      ? app.getLoginItemSettings({ args: [HIDDEN] }).openAtLogin
      : null,
  }
}

/** Brings the window to the front. */
function showWindow() {
  if (!window) return createWindow()
  reviveIfCrashed(window)
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

/**
 * Shows a reminder that does something when it is pressed, with its buttons:
 * the one that notes a habit, and the one that puts the alert off.
 */
function showReminder(given: unknown) {
  const reminder = given as Shown
  const { title, body, buttons } = reminder
  if (process.platform === 'win32') {
    const id = noteId(buttons.find((x) => x.habit)?.habit)
    const toastXml = toast(reminder)
    new Notification({ toastXml, ...(id && { id }) }).show()
    return
  }
  const plain = new Notification({ title, body })
  plain.on('click', showWindow)
  plain.show()
}

/**
 * Listens for what is pressed on the app's notifications, also on those from
 * before it was last quit. What it was goes to the page, as soon as there is
 * one. The buttons open nothing.
 */
function hearNotifications() {
  if (process.platform !== 'win32') return
  Notification.handleActivation(({ type, arguments: said }) => {
    const what = whatWasPressed(said)
    if (what) {
      pressed.push(what)
      window?.webContents.send('pressed')
    }
    if (type === 'click') showWindow()
  })
  // Electron hears of them from the first time notifications are used, which
  // is too late for the one the app was started by.
  if (process.argv.includes(FOR_NOTIFICATION)) Notification.isSupported()
}

/** Answers a call from the app's own page, and from no other. */
function answer(name: string, reply: (...given: unknown[]) => unknown) {
  ipcMain.handle(name, (event, ...given) => {
    if (!isOwnPage(event.senderFrame?.url)) throw new Error('Not allowed.')
    return reply(...given)
  })
}

answer('show', showWindow)
answer('notify', showReminder)
answer('take-pressed', () => pressed.splice(0))
answer('take-file', () => {
  const file = given
  given = null
  return file
})
answer('choices', currentChoices)
answer('choose', (change) => {
  const { keepRunning, startAtLogin, dailyCopy } = Object(change) as Record<
    string,
    unknown
  >
  if (typeof keepRunning === 'boolean') {
    saveChoices(choicesFile(), { ...readChoices(choicesFile()), keepRunning })
  }
  if (typeof dailyCopy === 'boolean') {
    saveChoices(choicesFile(), { ...readChoices(choicesFile()), dailyCopy })
  }
  if (typeof startAtLogin === 'boolean' && app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: startAtLogin, args: [HIDDEN] })
  }
  return currentChoices()
})

answer(
  'copy-due',
  () => readChoices(choicesFile()).dailyCopy && isCopyDue(copiesFolder()),
)
answer('keep-copy', (backup) => {
  if (typeof backup !== 'string') throw new Error('Not a backup.')
  try {
    saveCopy(copiesFolder(), backup)
  } catch (error) {
    console.warn("Couldn't keep today's copy:", error)
    throw error
  }
})
answer('show-copies', () => {
  const [newest] = copiesIn(copiesFolder())
  if (newest) shell.showItemInFolder(join(copiesFolder(), copyName(newest)))
})

answer('sync', async (serverUrl, token, body) => {
  const address = syncAddress(serverUrl)
  if (!address) throw new Error('Not a server address.')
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
  given = givenFile(process.argv.slice(1), process.cwd())
  app.on('second-instance', (_event, args, folder) => {
    if (args.includes(HIDDEN)) return
    const file = givenFile(args.slice(1), folder)
    if (file) given = file
    showWindow()
    if (file) window?.webContents.send('file')
  })
  app.on('activate', showWindow)
  app.on('before-quit', () => {
    quitting = true
  })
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
    createTray()
    // Started by a notification, it opens unless one of its buttons did it.
    createWindow({
      hidden: [HIDDEN, FOR_NOTIFICATION].some((x) => process.argv.includes(x)),
    })
    hearNotifications()
  })
}
