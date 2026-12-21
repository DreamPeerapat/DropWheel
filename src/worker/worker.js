// หน้าต่างซ่อน: ใช้ pdf.js วาด PDF เป็นรูป และดึงข้อความ
import * as pdfjs from '../../node_modules/pdfjs-dist/build/pdf.mjs'

const lib = (p) => new URL(`../../node_modules/pdfjs-dist/${p}`, import.meta.url).href
pdfjs.GlobalWorkerOptions.workerSrc = lib('build/pdf.worker.mjs')

async function open(bytes) {
  return pdfjs.getDocument({
    data: bytes,
    cMapUrl: lib('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: lib('standard_fonts/'),
    wasmUrl: lib('wasm/'),
  }).promise
}

async function text(doc) {
  const pages = []
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent()
    pages.push(tc.items.map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : '')).join(''))
  }
  return pages.join('\n\n')
}

async function render(doc, { mime = 'image/png', scale = 2 } = {}) {
  const out = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff' // พื้นขาว (JPG ไม่มีโปร่งใส)
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    const blob = await new Promise((r) => canvas.toBlob(r, mime, 0.92))
    out.push(new Uint8Array(await blob.arrayBuffer()))
    page.cleanup()
  }
  return out
}

dw.on('worker:job', async (id, kind, bytes, opts) => {
  let doc
  try {
    doc = await open(bytes)
    const result = kind === 'text' ? await text(doc) : await render(doc, opts)
    dw.send('worker:done', id, null, result)
  } catch (e) {
    dw.send('worker:done', id, String(e?.message || e))
  } finally {
    doc?.destroy()
  }
})
dw.send('worker:ready')
