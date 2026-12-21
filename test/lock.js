// ทดสอบ: หลังแปลงไฟล์ ต้องลบไฟล์ต้นฉบับ/ผลลัพธ์ได้ทันที ขณะแอปยังเปิดอยู่
const { app } = require('electron')
const fs = require('fs'), path = require('path')
const dir = process.argv[process.argv.length - 1]
app.whenReady().then(async () => {
  const ops = require('../src/ops')
  const sharp = require('sharp')
  let bad = 0
  for (const ext of ['jpg', 'png', 'webp', 'tiff', 'gif', 'avif']) for (const [op, target] of [['convert', ext === 'jpg' ? 'png' : 'jpg'], ['compress', null], ['clean', null], ['half', null], ['convert', 'pdf']]) {
    const src = path.join(dir, `src-${op}-${target}.${ext}`)
    await sharp({ create: { width: 800, height: 600, channels: 3, background: '#3d5a73' } }).toFormat(ext === 'jpg' ? 'jpeg' : ext).toFile(src)
    const outs = await ops.run({ op, target, paths: [src] })
    await ops.thumb(src)
    for (const f of [src, ...outs]) {
      try { const t = f + '.moved'; fs.renameSync(f, t); fs.unlinkSync(t) } catch (e) { bad++; console.log('LOCKED', op, target, ext, path.basename(f), e.code) }
    }
  }
  console.log(bad ? 'FAILED' : 'ALL DELETED')
  app.quit()
})
