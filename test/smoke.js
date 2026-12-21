// ทดสอบการแปลงทุกแบบด้วยไฟล์ตัวอย่าง (รันใน Electron: npx electron test/smoke.js <โฟลเดอร์ทดสอบ>)
const { app } = require('electron')
const path = require('path')
const fs = require('fs/promises')
const sharp = require('sharp')
const { PDFDocument, StandardFonts } = require('pdf-lib')
app.whenReady().then(async () => {
  const ops = require('../src/ops')
  const dir = process.argv[process.argv.length - 1]
  await fs.mkdir(dir, { recursive: true })
  const png = path.join(dir, 'photo.png')
  await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#4a7fb5' } })
    .composite([{ input: Buffer.from('<svg width="1200" height="800"><circle cx="600" cy="400" r="250" fill="#f4c542"/></svg>') }])
    .withMetadata({ exif: { IFD0: { Artist: 'test' } } }).png().toFile(png)
  const doc = await PDFDocument.create(); const f = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= 2; i++) doc.addPage([400, 300]).drawText(`Hello page ${i}`, { x: 40, y: 150, size: 24, font: f })
  const pdf = path.join(dir, 'doc.pdf'); await fs.writeFile(pdf, await doc.save())
  const txt = path.join(dir, 'note.txt'); await fs.writeFile(txt, 'บันทึกทดสอบภาษาไทย\nบรรทัดที่สอง <b>ไม่ใช่ตัวหนา</b>\n')
  const cases = [
    ['convert', 'jpg', [png]], ['convert', 'webp', [png]], ['convert', 'avif', [png]], ['convert', 'tiff', [png]], ['convert', 'pdf', [png]],
    ['compress', null, [png]], ['clean', null, [png]], ['half', null, [png]],
    ['convert', 'png', [pdf]], ['convert', 'jpg', [pdf]], ['convert', 'txt', [pdf]], ['split', null, [pdf]],
    ['merge', null, [png, pdf]], ['convert', 'pdf', [txt]], ['convert', 'png', [txt]],
  ]
  let fail = 0
  for (const [op, target, paths] of cases) {
    try {
      const outs = await ops.run({ op, target, paths })
      const info = await Promise.all(outs.map(async (o) => `${path.basename(o)} ${(await fs.stat(o)).size}B`))
      console.log('OK  ', op, target || '', '→', info.join(', '))
    } catch (e) { console.log('ERR ', op, target || '', '→', e.message); if (!(op === 'convert' && target === 'png' && paths[0] === txt)) fail++ }
  }
  const txtOut = await fs.readFile(path.join(dir, 'doc.txt'), 'utf8'); console.log('pdf text:', JSON.stringify(txtOut))
  const half = await sharp(path.join(dir, 'photo-half.png')).metadata(); console.log('half:', half.width, half.height)
  const clean = await sharp(path.join(dir, 'photo-clean.png')).metadata(); console.log('clean exif:', !!clean.exif)
  const c = await ops.cropTo(png, { left: 100, top: 50, width: 300, height: 200 }); const cm = await sharp(c).metadata(); console.log('crop:', path.basename(c), cm.width, cm.height)
  const pv = await ops.previewData(png); console.log('preview:', pv.width, pv.height, pv.dataUrl.length)
  console.log(fail ? `FAILED ${fail}` : 'ALL PASSED')
  app.exit(fail ? 1 : 0)
})
