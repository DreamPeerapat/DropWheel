// macOS: ไม่มีใบรับรอง Apple → เซ็นแบบ ad-hoc ไม่งั้น Apple Silicon จะเปิดไม่ได้ ("damaged")
const { execFileSync } = require('child_process')
const path = require('path')
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
}
