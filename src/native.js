// อ่านสถานะปุ่มเมาส์ขวา + ไฟล์ที่เลือกอยู่ใน Explorer/Finder (ผ่าน koffi — ไม่ต้องคอมไพล์)
const { execFile } = require('child_process')
const koffi = require('koffi')

const isWin = process.platform === 'win32'
const isMac = process.platform === 'darwin'

let api = null
try {
  if (isWin) {
    const u = koffi.load('user32.dll')
    api = {
      key: u.func('short __stdcall GetAsyncKeyState(int vKey)'),
      metric: u.func('int __stdcall GetSystemMetrics(int nIndex)'),
      fg: u.func('void* __stdcall GetForegroundWindow()'),
      cls: u.func('int __stdcall GetClassNameW(void* hWnd, _Out_ uint16_t* buf, int max)'),
    }
  } else if (isMac) {
    const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
    api = { btn: cg.func('bool CGEventSourceButtonState(int32_t state, uint32_t button)') }
  }
} catch (e) {
  console.warn('native mouse API unavailable:', e.message)
}

const available = () => !!api

// ปุ่มขวา (Windows อ่านปุ่มจริง → ถ้าสลับปุ่มซ้าย/ขวาไว้ ต้องอ่านปุ่มซ้ายแทน)
function rightDown() {
  if (!api) return false
  if (isWin) {
    const vk = api.metric(23 /* SM_SWAPBUTTON */) ? 0x01 : 0x02
    return (api.key(vk) & 0x8000) !== 0
  }
  return api.btn(0 /* combined session */, 1 /* right */)
}

// จดหน้าต่างที่อยู่ข้างหน้า ณ ตอนเริ่ม (ก่อนวงกลมโผล่)
function foreground() {
  if (!api || !isWin) return null
  const h = api.fg()
  const buf = new Uint16Array(64)
  const n = api.cls(h, buf, 64)
  return { hwnd: String(koffi.address(h)), cls: String.fromCharCode(...buf.slice(0, n)) }
}

function run(cmd, args, timeout = 4000) {
  return new Promise((res) => {
    execFile(cmd, args, { timeout, windowsHide: true }, (err, out) => res(err ? '' : String(out)))
  })
}

// รายการไฟล์ที่เลือกอยู่ (อาจว่าง)
async function selection(fg) {
  if (isWin) {
    if (!fg) return []
    const desktop = fg.cls === 'Progman' || fg.cls === 'WorkerW'
    const ps = `
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$sh=New-Object -ComObject Shell.Application
$out=@()
if(${desktop ? '$true' : '$false'}){
  $hw=0; $d=$sh.Windows().FindWindowSW([ref]0,[ref]0,8,[ref]$hw,1)
  if($d){ $out=@($d.Document.SelectedItems() | ForEach-Object { $_.Path }) }
} else {
  foreach($w in $sh.Windows()){ if([string]$w.HWND -eq '${fg.hwnd.replace(/\D/g, '')}'){ $s=@($w.Document.SelectedItems() | ForEach-Object { $_.Path }); if($s.Count){ $out=$s; break } } }
}
$out -join [char]10`
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps])
    return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
  }
  if (isMac) {
    // ครั้งแรก macOS จะถามสิทธิ์ให้ DropWheel ควบคุม Finder
    const js = 'var f=Application("Finder");var s=f.selection();s.map(function(i){return decodeURI(i.url()).replace(/^file:\\/\\//,"")}).join("\\n")'
    const out = await run('osascript', ['-l', 'JavaScript', '-e', js])
    return out.split('\n').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
  }
  return []
}

module.exports = { available, rightDown, foreground, selection }
