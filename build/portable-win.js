// Windows แบบพกพา (zip) ที่ Smart App Control ยอมให้รัน
// SAC บล็อกไฟล์ที่ไม่มีลายเซ็นและ "ไม่มีชื่อเสียง" — electron-builder แก้ electron.exe (ไอคอน/ชื่อ/fuse) จึงกลายเป็นไฟล์ใหม่ที่ถูกบล็อก
// ที่นี่ใช้ electron.exe ตัวจริงจาก npm แบบไม่แตะเนื้อไฟล์ (เปลี่ยนแค่ชื่อ) + วางแอปไว้ที่ resources/app
// ใช้: node build/portable-win.js   → dist/DropWheel-<ver>-win-x64-portable.zip
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.join(__dirname, '..')
const pkg = require(path.join(root, 'package.json'))
const name = `DropWheel-${pkg.version}-win-x64-portable`
const out = path.join(root, 'dist', name)
const electronDist = path.join(root, 'node_modules', 'electron', 'dist')
// บาง environment (เช่น GitHub Actions) npm ci ไม่ได้โหลดตัว Electron มา → สั่งสคริปต์ติดตั้งของ electron เอง
if (!fs.existsSync(path.join(electronDist, 'electron.exe'))) {
  execFileSync(process.execPath, [path.join(root, 'node_modules', 'electron', 'install.js')], { cwd: path.join(root, 'node_modules', 'electron'), stdio: 'inherit' })
}
if (!fs.existsSync(path.join(electronDist, 'electron.exe'))) throw new Error('electron.exe not found (run npm install on Windows)')

fs.rmSync(out, { recursive: true, force: true })
fs.cpSync(electronDist, out, { recursive: true })
fs.rmSync(path.join(out, 'resources', 'default_app.asar'), { force: true })
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'DropWheel.exe'))

// แอป: โค้ด + dependency สำหรับรันเท่านั้น (ไม่รวม electron / electron-builder)
const app = path.join(out, 'resources', 'app')
fs.mkdirSync(app, { recursive: true })
fs.cpSync(path.join(root, 'src'), path.join(app, 'src'), { recursive: true })
for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(root, f), path.join(app, f))
// --ignore-scripts: sharp/koffi มีไฟล์สำเร็จรูปในแพ็กเกจอยู่แล้ว
const npm = 'npm'
execFileSync(`${npm} ci --omit=dev --ignore-scripts --no-audit --no-fund`, { cwd: app, stdio: 'inherit', shell: true })

fs.writeFileSync(path.join(out, 'README.txt'), [
  'DropWheel (portable)',
  '',
  '1. Extract this whole folder somewhere you keep apps, e.g. Documents\\DropWheel.',
  '2. Run DropWheel.exe. It appears in the tray (bottom-right).',
  '3. Optional: tray menu > Launch at login.',
  '',
  'To update: quit DropWheel from the tray, replace the folder with the new one.',
  '',
].join('\r\n'))

const zip = path.join(root, 'dist', `${name}.zip`)
fs.rmSync(zip, { force: true })
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${out}' -DestinationPath '${zip}' -CompressionLevel Optimal`], { stdio: 'inherit' })
console.log('built', zip)
