// งานแปลง/แก้ไฟล์ทั้งหมด (ทำใน main process) — ไฟล์ผลลัพธ์วางข้างไฟล์ต้นฉบับเสมอ ไม่ทับของเดิม
const { BrowserWindow, ipcMain, app } = require('electron')
const fs = require('fs/promises')
const os = require('os')
const path = require('path')
const sharp = require('sharp')
const { PDFDocument } = require('pdf-lib')
const office = require('./office')

const IMG = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff', '.gif', '.heic', '.heif']
const TEXT = ['.txt', '.md', '.csv', '.log', '.json', '.html', '.htm']
const extOf = (p) => path.extname(p).toLowerCase()

function kindOf(p) {
  const e = extOf(p)
  if (IMG.includes(e)) return 'image'
  if (e === '.pdf') return 'pdf'
  if (TEXT.includes(e)) return 'text'
  if (office.isOffice(p)) return 'office'
  return 'other'
}

const exists = (p) => fs.access(p).then(() => true, () => false)

// ชื่อไฟล์ใหม่ข้างต้นฉบับ: "ชื่อ-suffix.ext" ถ้าซ้ำ → "ชื่อ-suffix (1).ext"
async function outPath(src, suffix, ext, dir = path.dirname(src)) {
  const base = path.basename(src, path.extname(src)) + suffix
  let p = path.join(dir, base + ext)
  for (let i = 1; await exists(p); i++) p = path.join(dir, `${base} (${i})${ext}`)
  return p
}

// ---------- รูปภาพ ----------
// ปิดแคชของ libvips — ไม่เก็บไฟล์ที่เปิดแล้วไว้ใน handle
sharp.cache(false)

async function loadImage(p) {
  const e = extOf(p)
  if (e === '.heic' || e === '.heif') {
    // sharp อ่าน HEIC (HEVC) ไม่ได้ — ถอดด้วย heic-convert ก่อน
    const convert = require('heic-convert')
    const png = await convert({ buffer: await fs.readFile(p), format: 'PNG' })
    return sharp(Buffer.from(png))
  }
  // อ่านเป็น buffer ก่อน — ถ้าส่งพาธให้ sharp ตรง ๆ libvips จะค้างไฟล์ไว้ (Windows ลบ/ย้ายไฟล์ต้นฉบับไม่ได้ "file in use")
  return sharp(await fs.readFile(p), { failOn: 'none' }).rotate() // หมุนตาม EXIF ให้ตรงกับที่ตาเห็น
}

const ENC = {
  jpg: { ext: '.jpg', fn: (s, q = 90) => s.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true }) },
  png: { ext: '.png', fn: (s) => s.png({ compressionLevel: 9 }) },
  webp: { ext: '.webp', fn: (s, q = 88) => s.webp({ quality: q }) },
  avif: { ext: '.avif', fn: (s, q = 60) => s.avif({ quality: q }) },
  tiff: { ext: '.tiff', fn: (s) => s.tiff({ compression: 'lzw' }) },
}
// นามสกุลต้นฉบับ → ตัวเข้ารหัส (HEIC/GIF เขียนกลับไม่ได้ → JPG)
function sameEncoder(p) {
  const e = extOf(p)
  if (e === '.png') return 'png'
  if (e === '.webp') return 'webp'
  if (e === '.avif') return 'avif'
  if (e === '.tif' || e === '.tiff') return 'tiff'
  return 'jpg'
}

async function convertImage(p, target) {
  if (target === 'pdf') return [await toPdf([p], await outPath(p, '', '.pdf'))]
  const enc = ENC[target]
  if (!enc) throw new Error(`Unknown format ${target}`)
  const out = await outPath(p, '', enc.ext)
  await enc.fn(await loadImage(p)).toFile(out)
  return [out]
}

async function compressImage(p) {
  const key = sameEncoder(p)
  let s = (await loadImage(p)).resize({ width: 3000, height: 3000, fit: 'inside', withoutEnlargement: true })
  if (key === 'png') s = s.png({ palette: true, quality: 80, compressionLevel: 9, effort: 8 })
  else if (key === 'webp') s = s.webp({ quality: 72 })
  else if (key === 'avif') s = s.avif({ quality: 45 })
  else if (key === 'tiff') s = s.tiff({ compression: 'jpeg', quality: 80 })
  else s = ENC.jpg.fn(s, 75)
  const out = await outPath(p, '-small', ENC[key].ext)
  await s.toFile(out)
  return [out]
}

// sharp ไม่คัดลอก EXIF/GPS/ข้อมูลกล้อง ไปไฟล์ใหม่ถ้าไม่สั่ง withMetadata — เขียนใหม่ก็สะอาดแล้ว
async function cleanImage(p) {
  const key = sameEncoder(p)
  const out = await outPath(p, '-clean', ENC[key].ext)
  await ENC[key].fn(await loadImage(p), 92).toFile(out)
  return [out]
}

async function halfImage(p) {
  const key = sameEncoder(p)
  const { data, info } = await (await loadImage(p)).png().toBuffer({ resolveWithObject: true })
  const out = await outPath(p, '-half', ENC[key].ext)
  await ENC[key].fn(sharp(data).resize(Math.max(1, Math.round(info.width / 2)))).toFile(out)
  return [out]
}

// ---------- PDF ----------
// รวมรูป/PDF หลายไฟล์เป็น PDF เดียว ตามลำดับที่ลากมา
async function toPdf(paths, out) {
  const doc = await PDFDocument.create()
  for (const p of paths) {
    const k = kindOf(p)
    if (k === 'pdf') {
      const src = await PDFDocument.load(await fs.readFile(p), { ignoreEncryption: true })
      const pages = await doc.copyPages(src, src.getPageIndices())
      pages.forEach((pg) => doc.addPage(pg))
    } else if (k === 'image') {
      const s = await loadImage(p)
      const meta = await s.metadata()
      const { data, info } = meta.hasAlpha
        ? await s.png().toBuffer({ resolveWithObject: true })
        : await ENC.jpg.fn(s, 90).toBuffer({ resolveWithObject: true })
      const img = meta.hasAlpha ? await doc.embedPng(data) : await doc.embedJpg(data)
      const w = info.width * 0.75
      const h = info.height * 0.75 // px → pt (96 dpi)
      doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h })
    } else {
      throw new Error(`${path.basename(p)} can't be merged into a PDF`)
    }
  }
  await fs.writeFile(out, await doc.save())
  return out
}

async function splitPdf(p) {
  const src = await PDFDocument.load(await fs.readFile(p), { ignoreEncryption: true })
  const outs = []
  for (const i of src.getPageIndices()) {
    const d = await PDFDocument.create()
    const [pg] = await d.copyPages(src, [i])
    d.addPage(pg)
    const out = await outPath(p, `-p${i + 1}`, '.pdf')
    await fs.writeFile(out, await d.save())
    outs.push(out)
  }
  return outs
}

// หน้าต่างซ่อนที่ใช้ pdf.js วาด PDF เป็นรูป / ดึงข้อความ
let worker = null
let workerReady = null
let seq = 0
const pending = new Map()
// ปิดหน้าต่าง pdf.js เมื่อว่าง 60 วิ (คืน RAM ~60 MB) · งานถัดไปเปิดใหม่เอง
let workerIdle = null
function workerDone() {
  clearTimeout(workerIdle)
  workerIdle = setTimeout(() => { if (!pending.size && worker && !worker.isDestroyed()) { worker.destroy(); worker = null } }, 60000)
}
function ensureWorker() {
  clearTimeout(workerIdle)
  if (worker && !worker.isDestroyed()) return workerReady
  worker = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'preload.js') } })
  workerReady = new Promise((resolve) => ipcMain.once('worker:ready', resolve))
  worker.loadFile(path.join(__dirname, 'worker', 'worker.html'))
  return workerReady
}
ipcMain.on('worker:done', (_e, id, err, result) => {
  const job = pending.get(id)
  if (!job) return
  pending.delete(id)
  if (!pending.size) workerDone()
  if (err) job.reject(new Error(err))
  else job.resolve(result)
})
async function pdfJob(kind, bytes, opts = {}) {
  await ensureWorker()
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker.webContents.send('worker:job', id, kind, bytes, opts)
  })
}

async function pdfTo(p, target) {
  const bytes = await fs.readFile(p)
  if (target === 'txt') {
    const text = await pdfJob('text', bytes)
    const out = await outPath(p, '', '.txt')
    await fs.writeFile(out, text, 'utf8')
    return [out]
  }
  const mime = target === 'jpg' ? 'image/jpeg' : 'image/png'
  const pages = await pdfJob('render', bytes, { mime, scale: 2 })
  const outs = []
  for (let i = 0; i < pages.length; i++) {
    const out = await outPath(p, pages.length > 1 ? `-p${i + 1}` : '', '.' + target)
    await fs.writeFile(out, Buffer.from(pages[i]))
    outs.push(out)
  }
  return outs
}

// ข้อความ/HTML → PDF ด้วยตัวพิมพ์ของ Chromium (ภาษาไทยใช้ฟอนต์ในเครื่อง)
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
async function textToPdf(p) {
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false } })
  let tmp = null
  try {
    if (['.html', '.htm'].includes(extOf(p))) {
      await w.loadFile(p)
    } else {
      const txt = await fs.readFile(p, 'utf8')
      const html = `<!doctype html><meta charset="utf-8"><style>
        body{margin:0;font:11pt/1.65 "Noto Sans Thai","Leelawadee UI","Sarabun","Thonburi",system-ui,sans-serif;
        white-space:pre-wrap;overflow-wrap:anywhere;color:#111}</style><body>${esc(txt)}</body>`
      tmp = path.join(os.tmpdir(), `dropwheel-${process.pid}-${Date.now()}.html`)
      await fs.writeFile(tmp, html, 'utf8')
      await w.loadFile(tmp)
    }
    const pdf = await w.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 },
    })
    const out = await outPath(p, '', '.pdf')
    await fs.writeFile(out, pdf)
    return [out]
  } finally {
    w.destroy()
    if (tmp) fs.unlink(tmp).catch(() => {})
  }
}

// ---------- ZIP ----------
// ไฟล์เดียว → "ชื่อ.zip" · หลายไฟล์/โฟลเดอร์ → "Archive.zip" ในโฟลเดอร์ของไฟล์แรก
async function zipFiles(paths) {
  const yazl = require('yazl')
  const zip = new yazl.ZipFile()
  const used = new Set()
  const unique = (name) => {
    let n = name
    for (let i = 1; used.has(n.toLowerCase()); i++) n = name.replace(/(\.[^./]+)?$/, ` (${i})$1`)
    used.add(n.toLowerCase())
    return n
  }
  const add = async (p, name) => {
    const st = await fs.stat(p)
    if (st.isDirectory()) {
      const kids = await fs.readdir(p)
      if (!kids.length) zip.addEmptyDirectory(name, { mtime: st.mtime })
      for (const k of kids) await add(path.join(p, k), `${name}/${k}`)
    } else if (st.isFile()) {
      // อ่านเป็น buffer — ไม่ค้าง handle ของไฟล์ต้นฉบับ
      zip.addBuffer(await fs.readFile(p), name, { mtime: st.mtime, compress: !/\.(zip|jpe?g|png|webp|avif|gif|heic|mp4|mov|mp3|7z|rar|gz)$/i.test(p) })
    }
  }
  for (const p of paths) await add(p, unique(path.basename(p)))
  const single = paths.length === 1
  const base = single ? path.basename(paths[0]).replace(/\.[^.]+$/, '') || path.basename(paths[0]) : 'Archive'
  const dir = path.dirname(paths[0])
  let out = path.join(dir, base + '.zip')
  for (let i = 1; await exists(out); i++) out = path.join(dir, `${base} (${i}).zip`)
  zip.end()
  await new Promise((res, rej) => {
    const ws = require('fs').createWriteStream(out)
    zip.outputStream.on('error', rej).pipe(ws).on('close', res).on('error', rej)
  })
  return out
}

// ---------- ตัวสั่งงานจากวงกลม ----------
async function run({ op, target, paths }) {
  const need = (p, kind) => { if (kindOf(p) !== kind) throw new Error(`${path.basename(p)} doesn't support this action`) }
  const outs = []
  if (op === 'zip') return [await zipFiles(paths)]
  if (op === 'merge') {
    outs.push(await toPdf(paths, await outPath(paths[0], '-merged', '.pdf')))
    return outs
  }
  for (const p of paths) {
    const k = kindOf(p)
    if (op === 'convert') {
      if (k === 'image') outs.push(...await convertImage(p, target))
      else if (k === 'pdf') outs.push(...await pdfTo(p, target))
      else if (k === 'text' && target === 'pdf') outs.push(...await textToPdf(p))
      else if (k === 'office' && target === 'pdf') outs.push(await office.toPdf(p, await outPath(p, '', '.pdf')))
      else throw new Error(`${path.basename(p)} can't be converted to ${target.toUpperCase()}`)
    } else if (op === 'compress') { need(p, 'image'); outs.push(...await compressImage(p)) }
    else if (op === 'clean') { need(p, 'image'); outs.push(...await cleanImage(p)) }
    else if (op === 'half') { need(p, 'image'); outs.push(...await halfImage(p)) }
    else if (op === 'split') { need(p, 'pdf'); outs.push(...await splitPdf(p)) }
    else throw new Error(`Unknown action ${op}`)
  }
  return outs
}

// ---------- หน้าต่างแก้ภาพ ----------
async function previewData(p) {
  const { data, info } = await (await loadImage(p)).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true })
  return { name: path.basename(p), width: info.width, height: info.height, dataUrl: `data:image/png;base64,${data.toString('base64')}` }
}

// รูปย่อสำหรับกลางวงกลม
async function thumb(p) {
  const buf = await (await loadImage(p)).resize(96, 72, { fit: 'cover' }).jpeg({ quality: 80 }).toBuffer()
  return `data:image/jpeg;base64,${buf.toString('base64')}`
}

async function cropTo(p, rect) {
  const r = ['left', 'top', 'width', 'height'].reduce((o, k) => ({ ...o, [k]: Math.max(0, Math.round(Number(rect?.[k]) || 0)) }), {})
  if (r.width < 1 || r.height < 1) throw new Error('Selection is too small')
  const key = sameEncoder(p)
  const out = await outPath(p, '-crop', ENC[key].ext)
  await ENC[key].fn((await loadImage(p)).extract(r), 92).toFile(out) // extract หลัง rotate = ตัดตามภาพที่หมุนแล้ว
  return out
}

async function saveBg(p, bytes) {
  const buf = Buffer.from(bytes)
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('Invalid image data')
  const out = await outPath(p, '-bg', '.png')
  await fs.writeFile(out, buf)
  return out
}

app.on('will-quit', () => { if (worker && !worker.isDestroyed()) worker.destroy() })

module.exports = { kindOf, run, previewData, thumb, cropTo, saveBg }
