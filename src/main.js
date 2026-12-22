// DropWheel — วงกลมลอย ลากไฟล์มาวางเพื่อแปลง/แก้ (Windows + macOS)
// เปิดวงกลมได้ 3 ทาง: คลิกขวาค้างแล้วลาก · คีย์ลัด Ctrl/Cmd+Shift+Space (ใช้ไฟล์ที่เลือกอยู่) · คลิกไอคอนที่ถาด
const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, ipcMain, nativeImage, shell, dialog, desktopCapturer } = require('electron')
const path = require('path')
const os = require('os')
const sharp = require('sharp')
const fs = require('fs/promises')
const ops = require('./ops')
const native = require('./native')

const WHEEL = 420
const SHORTCUT = 'CommandOrControl+Shift+Space'
const SHORTCUT_LABEL = process.platform === 'darwin' ? '⌘⇧Space' : 'Ctrl+Shift+Space'
const PRELOAD = path.join(__dirname, 'preload.js')
const isMac = process.platform === 'darwin'

let wheel = null
let tray = null
let gestureOn = native.available()
// เครื่องสเปกต่ำ (CPU ≤ 4 เธรด หรือ RAM < 8 GB): ปิดพื้นเบลอตั้งแต่เริ่ม (เปิดเองได้ที่ถาด)
const lowEnd = os.cpus().length <= 4 || os.totalmem() < 7.5 * 1024 ** 3
// พื้นวงกลมแบบกระจกฝ้า: macOS ต้องขอสิทธิ์บันทึกหน้าจอ จึงเปิดเฉพาะ Windows
let frostOn = !isMac && !lowEnd
const editors = new Map() // webContents.id → { mode, file }

// มีตัวอื่นเปิดอยู่แล้ว → ส่งต่อให้ตัวนั้นเปิดวงกลม แล้วออกโดยไม่ทำอะไร
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

const overlay = {
  frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
  fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, show: false,
  backgroundColor: '#00000000', webPreferences: { preload: PRELOAD },
}

// ---------- วงกลม ----------
function createWheel() {
  // backgroundThrottling ปิด: หน้าต่างซ่อนอยู่นานแล้วต้องตอบทันทีเมื่อเปิด (เครื่องช้าจะเห็นชัด)
  wheel = new BrowserWindow({ ...overlay, width: WHEEL, height: WHEEL, webPreferences: { ...overlay.webPreferences, backgroundThrottling: false } })
  wheel.setAlwaysOnTop(true, 'pop-up-menu')
  wheel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  wheel.loadFile(path.join(__dirname, 'wheel', 'wheel.html'))
  wheel.on('blur', () => wheel.webContents.send('wheel:blur'))
}

// via: 'gesture' (คลิกขวาค้างแล้วลาก) | 'key' (คีย์ลัด/ถาด)
let origin = { x: 0, y: 0 }
function showWheel(via, at = screen.getCursorScreenPoint(), fg = native.foreground()) {
  const wa = screen.getDisplayNearestPoint(at).workArea
  const x = Math.round(Math.min(Math.max(at.x - WHEEL / 2, wa.x), wa.x + wa.width - WHEEL))
  const y = Math.round(Math.min(Math.max(at.y - WHEEL / 2, wa.y), wa.y + wa.height - WHEEL))
  origin = { x, y }
  wheel.setBounds({ x, y, width: WHEEL, height: WHEEL })
  wheel.webContents.send('wheel:open', { via })
  const cap = frostOn ? captureBehind(x, y) : Promise.resolve()
  if (via === 'gesture') wheel.showInactive() // ตอนนี้ยังโปร่งใส (probe) ไม่แย่งโฟกัส การลากไฟล์จะได้ไม่หลุด
  else {
    // ถ่ายพื้นหลังให้เสร็จก่อนค่อยแสดง ไม่งั้นภาพจะติดวงกลมเอง (รอไม่เกิน 250 ms)
    Promise.race([cap, new Promise((r) => setTimeout(r, 250))]).then(() => { wheel.show(); wheel.focus() })
    sendSelection(fg)
  }
}

// ถ่ายภาพหน้าจอส่วนที่อยู่ใต้วงกลม (เผื่อขอบ FROST_PAD) ให้วงกลมเบลอเป็นพื้นแบบกระจกฝ้า
// ถ่ายตอนหน้าต่างยังมองไม่เห็น (probe โปร่งใส / ก่อน fade-in) ภาพจึงไม่มีวงกลมเองติดมา · ใช้ ~90 ms
const FROST_PAD = 40
// ภาพจะถูกเบลอ 22px อยู่แล้ว ถ่ายแค่ 1/4 ของความละเอียดจอก็พอ (เบากว่าเต็มจอ ~16 เท่า)
const FROST_SCALE = 0.25
let frostSeq = 0
let frostSlow = 0
async function captureBehind(x, y) {
  const seq = ++frostSeq
  const t0 = Date.now()
  try {
    const d = screen.getDisplayNearestPoint({ x: x + WHEEL / 2, y: y + WHEEL / 2 })
    const sf = d.scaleFactor * FROST_SCALE // พิกเซลภาพต่อ 1 หน่วยจอ
    const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * sf), height: Math.round(d.size.height * sf) } })
    // ช้าเกิน 400 ms สองครั้ง = เครื่องไม่ไหว → ปิดพื้นเบลอ
    if (Date.now() - t0 > 400 && ++frostSlow >= 2) { frostOn = false; buildTrayMenu() }
    const s = src.find((q) => q.display_id === String(d.id)) || (src.length === 1 ? src[0] : null)
    if (!s || seq !== frostSeq) return
    const size = s.thumbnail.getSize()
    const rx = Math.max(0, Math.round((x - d.bounds.x - FROST_PAD) * sf))
    const ry = Math.max(0, Math.round((y - d.bounds.y - FROST_PAD) * sf))
    const box = Math.round((WHEEL + 2 * FROST_PAD) * sf)
    const crop = s.thumbnail.crop({ x: rx, y: ry, width: Math.min(box, size.width - rx), height: Math.min(box, size.height - ry) })
    // ตำแหน่งของภาพเทียบกับหน้าต่าง (หน่วย CSS px) — ชิดขอบจอแล้วภาพอาจถูกตัด
    const left = rx / sf - (x - d.bounds.x)
    const top = ry / sf - (y - d.bounds.y)
    if (process.env.DW_DEV) console.log('[frost] sent', Math.round(crop.getSize().width), 'px in', Date.now() - t0, 'ms')
    wheel.webContents.send('wheel:frost', { url: `data:image/jpeg;base64,${crop.toJPEG(80).toString('base64')}`, left, top, w: crop.getSize().width / sf, h: crop.getSize().height / sf })
  } catch (e) { if (process.env.DW_DEV) console.log('[frost] failed', e.message) /* ไม่มีพื้นเบลอก็ใช้พื้นทึบตามเดิม */ }
}

// ไฟล์ที่เลือกอยู่ใน Explorer/Finder → ส่งให้วงกลมพร้อมรูปย่อ
let selSeq = 0
async function sendSelection(fg) {
  const seq = ++selSeq
  const paths = await native.selection(fg)
  if (seq !== selSeq || !paths.length || !wheel.isVisible()) return
  wheel.webContents.send('wheel:files', await describe(paths))
}
async function statKind(p) {
  const st = await fs.stat(p).catch(() => null)
  return { kind: st?.isDirectory() ? 'folder' : ops.kindOf(p), size: st?.size || 0 }
}
async function describe(paths) {
  const files = await Promise.all(paths.map(async (p) => ({
    path: p, name: path.basename(p), ...await statKind(p),
  })))
  if (files[0].kind === 'image') files[0].thumb = await ops.thumb(files[0].path).catch(() => null)
  return files
}

// ---------- คลิกขวาค้างแล้วลาก = เปิดวงกลม ----------
// อ่านปุ่มขวา + ตำแหน่งเมาส์ทุก 30 ms: กดขวาแล้วลากเกิน 24 px → วางหน้าต่างโปร่งใส (probe) ตรงจุดที่กด
// วงกลมจะแสดงก็ต่อเมื่อมีไฟล์ถูกลากเข้ามาจริง (dragenter) — คลิกขวาลากบนพื้นที่ว่างจึงไม่มีอะไรขึ้น
// ระหว่างยังกดค้าง ส่งตำแหน่งเมาส์ให้วงกลม (ใช้ชี้กลีบ) · ปล่อยปุ่ม = เลือก
const GESTURE = { minMove: 24 }
let press = null // { x, y, fg, open }
function pollGesture() {
  if (!gestureOn || !wheel) return
  const down = native.rightDown()
  if (!down && !press) return // ว่างอยู่: อ่านแค่ปุ่ม ไม่ต้องอ่านตำแหน่งเมาส์
  const p = screen.getCursorScreenPoint()
  if (down && !press) {
    press = { x: p.x, y: p.y, fg: native.foreground(), open: false }
    return
  }
  if (!press) return
  if (down) {
    if (!press.open && Math.hypot(p.x - press.x, p.y - press.y) >= GESTURE.minMove && !wheel.isVisible()) {
      press.open = true
      showWheel('gesture', { x: press.x, y: press.y }, press.fg)
    }
    if (press.open) wheel.webContents.send('wheel:pointer', { x: p.x - origin.x, y: p.y - origin.y })
    return
  }
  if (press.open) wheel.webContents.send('wheel:release', { x: p.x - origin.x, y: p.y - origin.y })
  press = null
}

// ---------- หน้าต่างแก้ภาพ (ครอป / ใส่พื้นหลัง) ----------
// หน้าต่างแก้ภาพ: 80% ของจอที่เมาส์อยู่ (อย่างน้อย 820×680)
function editorSize() {
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  return { width: Math.max(820, Math.round(wa.width * 0.8)), height: Math.max(680, Math.round(wa.height * 0.85)) }
}

function openEditor(mode, file) {
  const win = new BrowserWindow({
    ...editorSize(), minWidth: 640, minHeight: 540, backgroundColor: '#1b1b1d', autoHideMenuBar: true,
    title: mode === 'crop' ? 'Crop' : 'Backdrop', webPreferences: { preload: PRELOAD },
  })
  const id = win.webContents.id
  editors.set(id, { mode, file })
  win.on('closed', () => editors.delete(id))
  win.loadFile(path.join(__dirname, 'editor', 'editor.html'), { query: { mode } })
}

// ---------- IPC ----------
ipcMain.on('wheel:hide', () => wheel.hide())
ipcMain.on('reveal', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p) })

ipcMain.handle('wheel:pick', async () => {
  const r = await dialog.showOpenDialog(wheel, { properties: ['openFile', 'multiSelections'] }) // โฟลเดอร์: เลือกใน Explorer แล้วลากขวา/คีย์ลัด
  if (r.canceled) return []
  return describe(r.filePaths)
})

ipcMain.handle('wheel:run', async (_e, { op, target, paths }) => {
  try {
    if (!Array.isArray(paths) || !paths.length) throw new Error('No files')
    if (op === 'crop' || op === 'bg') {
      if (ops.kindOf(paths[0]) !== 'image') throw new Error('Images only')
      openEditor(op, paths[0])
      return { ok: true, editor: true }
    }
    const outputs = await ops.run({ op, target, paths })
    const sum = async (list) => (await Promise.all(list.map((p) => fs.stat(p).then((s) => s.size, () => 0)))).reduce((a, b) => a + b, 0)
    return { ok: true, outputs, before: await sum(paths), after: await sum(outputs) }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  }
})

ipcMain.handle('editor:load', async (e) => {
  const job = editors.get(e.sender.id)
  if (!job) throw new Error('File not found')
  return ops.previewData(job.file)
})
ipcMain.handle('editor:crop', async (e, rect) => {
  const job = editors.get(e.sender.id)
  return ops.cropTo(job.file, rect)
})
ipcMain.handle('editor:saveBg', async (e, bytes) => {
  const job = editors.get(e.sender.id)
  return ops.saveBg(job.file, bytes)
})

// ---------- ถาด ----------
async function trayIcon() {
  const size = 32
  const color = isMac ? '#000' : '#fff'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="12.5" fill="none" stroke="${color}" stroke-width="3"/>
    <circle cx="16" cy="16" r="4.5" fill="${color}"/></svg>`
  const png = await sharp(Buffer.from(svg)).png().toBuffer()
  const img = nativeImage.createFromBuffer(png, { scaleFactor: 2 })
  if (isMac) img.setTemplateImage(true)
  return img
}
function buildTrayMenu() {
  if (!tray) return
  const login = app.getLoginItemSettings().openAtLogin
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Open wheel   ${SHORTCUT_LABEL}`, click: () => showWheel('key') },
    { type: 'separator' },
    { label: 'Right-drag to open', type: 'checkbox', checked: gestureOn, enabled: native.available(), click: (i) => { gestureOn = i.checked } },
    { label: 'Frosted glass background', type: 'checkbox', checked: frostOn, visible: !isMac, click: (i) => { frostOn = i.checked } },
    { label: 'Launch at login', type: 'checkbox', checked: login, click: (i) => { app.setLoginItemSettings({ openAtLogin: i.checked }); buildTrayMenu() } },
    { type: 'separator' },
    { label: 'Quit DropWheel', click: () => app.quit() },
  ]))
}

// เปิดอัตโนมัติตอนเข้าเครื่องชี้ไปที่ตัวอื่น (เช่น ตัวติดตั้งเก่าที่ Smart App Control บล็อก) → ย้ายมาชี้ตัวนี้
// Windows ใช้ชื่อเดียวกัน (electron.app.DropWheel) จึงเขียนทับได้เลย
function fixLoginItem() {
  if (isMac || !app.isPackaged) return
  require('child_process').execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'electron.app.DropWheel'], { windowsHide: true }, (err, out) => {
    if (err) return // ไม่ได้ตั้งให้เปิดตอนเข้าเครื่อง
    const cur = String(out).match(/REG_SZ\s+"?([^"\r\n]+)/)?.[1]?.trim()
    if (cur && cur.toLowerCase() !== process.execPath.toLowerCase()) {
      app.setLoginItemSettings({ openAtLogin: true })
      buildTrayMenu()
    }
  })
}

app.whenReady().then(async () => {
  if (!gotLock) return
  if (isMac && app.dock) app.dock.hide()
  fixLoginItem()
  createWheel()
  setInterval(pollGesture, 30)
  tray = new Tray(await trayIcon())
  tray.setToolTip('DropWheel')
  buildTrayMenu()
  if (!isMac) tray.on('click', () => showWheel('key'))
  if (!globalShortcut.register(SHORTCUT, () => (wheel.isVisible() ? wheel.hide() : showWheel('key')))) {
    console.warn(`Shortcut ${SHORTCUT_LABEL} is already used by another app`)
  }
  // ใช้ตอนพัฒนา: DW_DEV=crop|bg|wheel และ DW_DEV_FILE=<ไฟล์ภาพ>
  if (process.env.DW_DEV === 'wheel') setTimeout(() => showWheel('key'), 600)
  else if (process.env.DW_DEV && process.env.DW_DEV_FILE) openEditor(process.env.DW_DEV, process.env.DW_DEV_FILE)
})

app.on('second-instance', () => showWheel('key'))
app.on('window-all-closed', () => { /* อยู่ที่ถาด ไม่ปิดแอป */ })
app.on('will-quit', () => globalShortcut.unregisterAll())
