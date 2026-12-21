// Word / PowerPoint / Excel → PDF
// ใช้โปรแกรม Office ที่ติดตั้งอยู่ (ผลตรงกับที่เห็นในโปรแกรม) · ไม่มี → LibreOffice · ไม่มีทั้งคู่ → แจ้งให้ติดตั้ง
const { execFile } = require('child_process')
const fs = require('fs/promises')
const fss = require('fs')
const os = require('os')
const path = require('path')

const APP = {
  word: ['.doc', '.docx', '.docm', '.rtf', '.odt'],
  powerpoint: ['.ppt', '.pptx', '.pptm', '.pps', '.ppsx', '.odp'],
  excel: ['.xls', '.xlsx', '.xlsm', '.ods'],
}
const appOf = (p) => {
  const e = path.extname(p).toLowerCase()
  return Object.keys(APP).find((a) => APP[a].includes(e)) || null
}
const isOffice = (p) => !!appOf(p)

const isWin = process.platform === 'win32'
const isMac = process.platform === 'darwin'
const TIMEOUT = 180000

function exec(cmd, args, opts = {}) {
  return new Promise((res, rej) => {
    execFile(cmd, args, { timeout: TIMEOUT, windowsHide: true, maxBuffer: 4 << 20, ...opts }, (err, stdout, stderr) => {
      if (err) rej(new Error(String(stderr || stdout || err.message).trim().split(/\r?\n/).pop() || err.message))
      else res(String(stdout))
    })
  })
}

// ---------- Windows: COM ผ่าน PowerShell (พาธส่งทาง env ไม่ต่อสตริง) ----------
const PS = {
  word: `
$a = New-Object -ComObject Word.Application
try {
  $a.Visible = $false; $a.DisplayAlerts = 0
  $d = $a.Documents.Open($env:DW_IN, $false, $true)
  $out = $env:DW_OUT; $fmt = 17 # wdFormatPDF
  try { $d.SaveAs([ref]$out, [ref]$fmt) } finally { $d.Close($false) }
} finally { $a.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($a) }`,
  powerpoint: `
$a = New-Object -ComObject PowerPoint.Application
$p = $a.Presentations.Open($env:DW_IN, -1, 0, 0)
try { $p.SaveAs($env:DW_OUT, 32) } finally {
  $p.Close()
  # PowerPoint มีได้ตัวเดียว — ปิดเฉพาะถ้าผู้ใช้ไม่ได้เปิดงานอื่นค้างไว้
  if ($a.Presentations.Count -eq 0) { $a.Quit() }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($a)
}`,
  excel: `
$a = New-Object -ComObject Excel.Application
try {
  $a.Visible = $false; $a.DisplayAlerts = $false
  $b = $a.Workbooks.Open($env:DW_IN, 0, $true)
  $b.ExportAsFixedFormat(0, $env:DW_OUT)
  $b.Close($false)
} finally { $a.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($a) }`,
}
const ofWinHas = (app) => new Promise((res) => {
  // มี ProgID ใน registry = ติดตั้ง Office ตัวนั้นแล้ว
  const key = { word: 'Word.Application', powerpoint: 'PowerPoint.Application', excel: 'Excel.Application' }[app]
  execFile('reg', ['query', `HKCR\\${key}\\CLSID`], { windowsHide: true }, (err) => res(!err))
})
async function viaOfficeWin(app, src, out) {
  const script = `$ErrorActionPreference = 'Stop'\n${PS[app]}`
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    env: { ...process.env, DW_IN: src, DW_OUT: out },
  })
}

// ---------- macOS: AppleScript (ครั้งแรกระบบจะถามสิทธิ์ควบคุมโปรแกรม) ----------
const MAC_APP = { word: 'Microsoft Word', powerpoint: 'Microsoft PowerPoint', excel: 'Microsoft Excel' }
const OSA = {
  word: `on run argv
  set outF to (POSIX file (item 2 of argv)) as string
  tell application "Microsoft Word"
    set d to open (POSIX file (item 1 of argv)) read only true
    save as d file name outF file format format PDF
    close d saving no
  end tell
end run`,
  powerpoint: `on run argv
  tell application "Microsoft PowerPoint"
    set p to open (POSIX file (item 1 of argv))
    save p in (POSIX file (item 2 of argv)) as save as PDF
    close p saving no
  end tell
end run`,
  excel: `on run argv
  set outF to (POSIX file (item 2 of argv)) as string
  tell application "Microsoft Excel"
    set b to open workbook workbook file name (POSIX file (item 1 of argv)) read only true
    save workbook as b filename outF file format PDF file format
    close b saving no
  end tell
end run`,
}
const macHas = (app) => fss.existsSync(`/Applications/${MAC_APP[app]}.app`)
async function viaOfficeMac(app, src, out) {
  await exec('osascript', ['-e', OSA[app], src, out])
}

// ---------- LibreOffice ----------
function sofficePath() {
  const list = isWin
    ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'LibreOffice', 'program', 'soffice.exe'),
       path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'LibreOffice', 'program', 'soffice.exe')]
    : ['/Applications/LibreOffice.app/Contents/MacOS/soffice', '/opt/homebrew/bin/soffice', '/usr/local/bin/soffice', '/usr/bin/soffice']
  return list.find((p) => fss.existsSync(p)) || null
}
async function viaLibre(soffice, src, out) {
  // แปลงลงโฟลเดอร์ชั่วคราว (ชื่อผลลัพธ์ = ชื่อต้นฉบับ.pdf) แล้วย้ายไปที่ out · โปรไฟล์แยก ไม่ชนกับ LibreOffice ที่ผู้ใช้เปิดอยู่
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-lo-'))
  try {
    const profile = 'file:///' + path.join(tmp, 'profile').replace(/\\/g, '/').replace(/^\//, '')
    await exec(soffice, [`-env:UserInstallation=${profile}`, '--headless', '--convert-to', 'pdf', '--outdir', tmp, src])
    const made = path.join(tmp, path.basename(src).replace(/\.[^.]+$/, '') + '.pdf')
    await fs.copyFile(made, out)
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
  }
}

// แปลง 1 ไฟล์ → out (.pdf)
async function toPdf(src, out) {
  const app = appOf(src)
  if (!app) throw new Error(`${path.basename(src)} is not an Office file`)
  let officeErr = null
  if (isWin && (await ofWinHas(app))) {
    try { await viaOfficeWin(app, src, out); return out } catch (e) { officeErr = e }
  } else if (isMac && macHas(app)) {
    try { await viaOfficeMac(app, src, out); return out } catch (e) { officeErr = e }
  }
  const soffice = sofficePath()
  if (soffice) { await viaLibre(soffice, src, out); return out }
  if (officeErr) throw new Error(`${MAC_APP[app]} could not convert ${path.basename(src)}: ${officeErr.message}`)
  throw new Error(`Needs ${MAC_APP[app]} or LibreOffice`)
}

module.exports = { isOffice, appOf, toPdf }
