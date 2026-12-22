// วงกลม: วงนอก = แปลงชนิดไฟล์ · วงใน = เครื่องมือ · กลาง = ยกเลิก/เลือกไฟล์
const C = 210
const R = { center: 64, in0: 74, in1: 126, out0: 134, out1: 188, disc: 200 }

// ไอคอนเส้น 24×24
const ICON = {
  compress: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  clean: 'M20 20H9l-5-5a1.5 1.5 0 0 1 0-2.1L13 4a1.5 1.5 0 0 1 2.1 0L20 9a1.5 1.5 0 0 1 0 2.1L11 20M8.5 8.5l7 7',
  half: 'M3 3h18v18H3zM3 12h9v9',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2',
  bg: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  split: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
  merge: 'M12 2l10 5-10 5L2 7zM2 17l10 5 10-5M2 12l10 5 10-5',
  drop: 'M12 4v11M7 10l5 5 5-5M4 20h16',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6',
  pdf: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  text: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h8',
  files: 'M8 7V5a2 2 0 0 1 2-2h6l4 4v10a2 2 0 0 1-2 2h-2M4 9a2 2 0 0 1 2-2h6l4 4v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  check: 'M5 12.5l4.5 4.5L19 7',
  alert: 'M12 9v4M12 16.5h.01M12 3l9.5 17h-19z',
  spin: 'M12 3a9 9 0 1 1-9 9',
  x: 'M6 6l12 12M18 6L6 18',
  zip: 'M21 8v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8M2 3h20v5H2zM10 12h4',
}

// [op, target, label, คำอธิบายตอนชี้, ใช้ได้กับไฟล์เดียวเท่านั้น]
const SETS = {
  image: {
    outer: [
      ['convert', 'jpg', 'JPG'], ['convert', 'png', 'PNG'], ['convert', 'webp', 'WEBP'],
      ['convert', 'avif', 'AVIF'], ['convert', 'tiff', 'TIFF'], ['convert', 'pdf', 'PDF'],
    ],
    inner: [
      ['compress', null, 'Compress', 'Make the file smaller'],
      ['clean', null, 'Clean', 'Strip location & camera data'],
      ['half', null, 'Half', 'Resize to 50%'],
      ['crop', null, 'Crop', 'Crop the image', true],
      ['bg', null, 'Backdrop', 'Add a background', true],
    ],
  },
  pdf: {
    outer: [['convert', 'png', 'PNG'], ['convert', 'jpg', 'JPG'], ['convert', 'txt', 'TXT']],
    inner: [['split', null, 'Split', 'One file per page']],
  },
  text: { outer: [['convert', 'pdf', 'PDF']], inner: [] },
  office: { outer: [['convert', 'pdf', 'PDF']], inner: [] }, // Word / PowerPoint / Excel
}
const MERGE = ['merge', null, 'Merge', 'Combine into one PDF']
const ZIP = ['zip', null, 'Zip', 'Pack into one .zip']
const KIND = { image: 'Image', pdf: 'PDF', text: 'Text', office: 'Document', other: 'File', folder: 'Folder', mixed: 'Mixed files' }

const $ = (id) => document.getElementById(id)
const svg = $('svg')
const NS = 'http://www.w3.org/2000/svg'

const st = {
  phase: 'hidden', // hidden | probe | idle | ready | busy | done | error
  via: 'key', // gesture | key
  dropped: false,
  dragging: false,
  picking: false,
  kind: null,
  count: 0,
  files: null, // [{path,name,kind,size,thumb}] จาก dialog / ไฟล์ที่เลือกใน Explorer-Finder
  rings: { inner: [], outer: [] },
  hot: null,
  last: null,
  timers: {},
}

function setPhase(p) {
  st.phase = p
  document.body.className = `open ${p}`
  document.body.classList.toggle('has-thumb', !!st.files?.[0]?.thumb && st.count === 1)
}
function fmtSize(b) {
  if (b >= 1e6) return `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} MB`
  if (b >= 1e3) return `${Math.round(b / 1e3)} KB`
  return `${b} B`
}
function outName(target) {
  const n = st.files?.length === 1 ? st.files[0].name : null
  return n ? n.replace(/\.[^.]+$/, '') + '.' + target : ''
}
function glyph(name) {
  $('glyph').innerHTML = `<path d="${ICON[name]}"/>`
}
function say(title, sub = '', icon = null) {
  $('title').textContent = title
  $('sub').textContent = sub
  if (icon) glyph(icon)
}
function clearTimer(k) { clearTimeout(st.timers[k]); st.timers[k] = null }
function later(k, ms, fn) { clearTimer(k); st.timers[k] = setTimeout(fn, ms) }

function hide() {
  for (const k of Object.keys(st.timers)) clearTimer(k)
  document.body.className = ''
  st.phase = 'hidden'
  st.dragging = false
  setTimeout(() => dw.send('wheel:hide'), 120)
}

// ---------- ชนิดไฟล์ ----------
function kindFromMime(t) {
  if (!t) return 'image' // HEIC บางเครื่องไม่มี MIME — เดาว่าเป็นรูป แล้ว main ตรวจจากนามสกุลอีกที
  if (t.startsWith('image/')) return 'image'
  if (t === 'application/pdf') return 'pdf'
  if (/officedocument|msword|ms-excel|ms-powerpoint|opendocument\.(text|spreadsheet|presentation)|rtf/.test(t)) return 'office'
  if (t.startsWith('text/') || t === 'application/json') return 'text'
  return 'other'
}
function ringsFor(kinds, count) {
  const set = new Set(kinds)
  let outer = []
  let inner = []
  if (set.size === 1) {
    const k = [...set][0]
    if (SETS[k]) {
      outer = SETS[k].outer
      inner = SETS[k].inner.filter((s) => !(s[4] && count > 1))
    }
  }
  const mergeable = count > 1 && [...set].every((k) => k === 'image' || k === 'pdf')
  if (mergeable) inner = [...inner, MERGE]
  inner = [...inner, ZIP] // zip ได้ทุกชนิด รวมโฟลเดอร์
  return { outer, inner }
}
function restingText() {
  const what = st.count > 1 ? `${st.count} files` : st.files?.[0]?.name || KIND[st.kind] || 'File'
  const hint = !st.files ? 'Drop on an action' : st.via === 'gesture' ? 'Release on an action' : 'Pick an action'
  return [what, st.count > 1 ? KIND[st.kind] || '' : hint]
}
function kindIcon() {
  if (st.count > 1 || st.kind === 'folder' || st.kind === 'other') return 'files'
  return st.kind === 'image' ? 'image' : st.kind === 'pdf' ? 'pdf' : 'text'
}
function setup(kinds, count) {
  st.count = count
  const set = new Set(kinds)
  st.kind = set.size === 1 ? [...set][0] : 'mixed'
  st.rings = ringsFor(kinds, count)
  draw()
  if (!st.rings.outer.length && !st.rings.inner.length) {
    setPhase('error')
    say('Not supported', 'Release anywhere to close', 'alert')
  } else {
    setPhase('ready')
    say(...restingText(), kindIcon())
  }
}

// ---------- วาด ----------
const rad = (d) => ((d - 90) * Math.PI) / 180
const pt = (r, d) => [C + r * Math.cos(rad(d)), C + r * Math.sin(rad(d))]
function arcPath(r0, r1, a0, a1) {
  const large = a1 - a0 > 180 ? 1 : 0
  const [x0, y0] = pt(r1, a0)
  const [x1, y1] = pt(r1, a1)
  const [x2, y2] = pt(r0, a1)
  const [x3, y3] = pt(r0, a0)
  return `M${x0} ${y0} A${r1} ${r1} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 ${large} 0 ${x3} ${y3}Z`
}
function ringPath(r0, r1) {
  return `M${C} ${C - r1} A${r1} ${r1} 0 1 1 ${C - 0.01} ${C - r1}Z M${C} ${C - r0} A${r0} ${r0} 0 1 0 ${C + 0.01} ${C - r0}Z`
}
function el(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  parent?.appendChild(n)
  return n
}
function drawRing(list, r0, r1, cls, delay0) {
  const n = list.length
  if (!n) return
  const step = 360 / n
  // ช่องว่างระหว่างกลีบคงที่เป็นพิกเซล (กลีบแคบ/กว้างดูเท่ากัน) + stroke 12 ทำให้มุมมน
  const pad = 6
  const gapDeg = (r) => ((pad + 4) / r) * (180 / Math.PI)
  list.forEach((s, i) => {
    const g = el('g', { class: `seg ${cls}`, 'data-ring': cls, 'data-i': i }, svg)
    g.style.transitionDelay = `${delay0 + i * 18}ms`
    if (n === 1) {
      el('path', { d: ringPath(r0 + pad, r1 - pad), 'fill-rule': 'evenodd' }, g)
    } else {
      const mid = i * step
      const go = gapDeg(r1 - pad)
      const gi = gapDeg(r0 + pad)
      // ใช้ path ตามรัศมีนอก/ในแยกกัน ให้ช่องว่างกว้างเท่ากันทั้งสองขอบ
      const [x0, y0] = pt(r1 - pad, mid - step / 2 + go)
      const [x1, y1] = pt(r1 - pad, mid + step / 2 - go)
      const [x2, y2] = pt(r0 + pad, mid + step / 2 - gi)
      const [x3, y3] = pt(r0 + pad, mid - step / 2 + gi)
      const ro = r1 - pad
      const ri = r0 + pad
      el('path', { d: `M${x0} ${y0} A${ro} ${ro} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${ri} ${ri} 0 0 0 ${x3} ${y3}Z` }, g)
    }
    const ang = n === 1 ? 0 : i * step
    const [x, y] = pt((r0 + r1) / 2, ang)
    if (cls === 'outer') {
      const t = el('text', { x, y, class: 'fmt' }, g)
      t.textContent = s[2]
    } else {
      const ico = el('g', { class: 'ico', transform: `translate(${x - 9} ${y - 15}) scale(.75)` }, g)
      el('path', { d: ICON[s[0]] || ICON.x }, ico)
      const t = el('text', { x, y: y + 10, class: 'lbl' }, g)
      t.textContent = s[2]
    }
  })
}
function draw() {
  svg.replaceChildren()
  el('circle', { class: 'disc', cx: C, cy: C, r: R.disc }, svg)
  el('circle', { class: 'disc-ring', cx: C, cy: C, r: R.disc - 0.5 }, svg)
  const { inner, outer } = st.rings
  if (!inner.length && !outer.length) return
  drawRing(inner, R.in0, outer.length ? R.in1 : R.out1, 'inner', 0)
  drawRing(outer, inner.length ? R.out0 : R.in0, R.out1, 'outer', 40)
}

// ---------- ชี้ ----------
function hitAt(x, y) {
  const dx = x - C
  const dy = y - C
  const r = Math.hypot(dx, dy)
  if (r <= R.center || r > R.disc) return null
  const { inner, outer } = st.rings
  let ring = null
  if (inner.length && r <= (outer.length ? (R.in1 + R.out0) / 2 : R.out1)) ring = 'inner'
  else if (outer.length) ring = 'outer'
  if (!ring) return null
  const list = st.rings[ring]
  const step = 360 / list.length
  const ang = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360
  const i = Math.floor((ang + step / 2) / step) % list.length
  return { ring, i, seg: list[i] }
}
function hover(x, y) {
  if (st.phase !== 'ready') return
  const h = hitAt(x, y)
  const key = h ? `${h.ring}:${h.i}` : null
  if (key === st.hot) return
  st.hot = key
  svg.querySelectorAll('.seg').forEach((g) => g.classList.toggle('hot', `${g.dataset.ring}:${g.dataset.i}` === key))
  if (h) {
    const seg = h.seg
    const [op, , label, desc] = seg
    const many = st.count > 1 ? `${st.count} files` : ''
    if (op === 'convert') say(`To ${label}`, many || outName(seg[1]) || 'Convert', kindIcon())
    else say(label, desc || many, kindIcon())
  } else {
    say(...restingText(), kindIcon())
  }
}

// ---------- ทำงาน ----------
async function run(seg, paths) {
  const [op, target] = seg
  setPhase('busy')
  say('Working…', paths.length > 1 ? `${paths.length} files` : '', 'spin')
  const res = await dw.invoke('wheel:run', { op, target, paths })
  if (res.ok && res.editor) return hide()
  if (res.ok) {
    st.last = res.outputs?.[0] || null
    setPhase('done')
    const n = res.outputs?.length || 0
    const sizes = res.before && res.after ? `${fmtSize(res.before)} → ${fmtSize(res.after)}` : ''
    say(sizes || (n > 1 ? `Saved ${n} files` : 'Saved'), sizes && n > 1 ? `${n} files · click to show` : 'Click to show in folder', 'check')
    later('close', 1800, hide)
  } else {
    setPhase('error')
    say('Failed', res.error || '', 'alert')
    later('close', 3200, hide)
  }
}

// ---------- ลากไฟล์ ----------
document.addEventListener('dragenter', (e) => {
  e.preventDefault()
  clearTimer('leave')
  clearTimer('probe')
  st.dragging = true
  if (['probe', 'idle', 'hidden', 'done', 'error'].includes(st.phase)) {
    const items = [...(e.dataTransfer?.items || [])].filter((i) => i.kind === 'file')
    if (!items.length) return
    st.files = null
    clearTimer('noFiles')
    setup(items.map((i) => kindFromMime(i.type)), items.length)
  }
})
document.addEventListener('dragover', (e) => {
  e.preventDefault()
  clearTimer('leave')
  e.dataTransfer.dropEffect = 'copy'
  hover(e.clientX, e.clientY)
})
document.addEventListener('dragleave', () => {
  // ยังกดปุ่มขวาค้าง (เปิดด้วยการลากขวา): ไม่ปิดเอง ให้ตอนปล่อยปุ่มตัดสิน
  if (st.held) return
  // ออกนอกหน้าต่าง (ไม่ใช่แค่ย้ายระหว่าง element) → รอสักครู่แล้วปิด · เครื่องช้า dragover มาห่าง จึงรอ 800 ms
  later('leave', 800, () => { if (st.phase === 'ready' || st.phase === 'error') hide() })
})
document.addEventListener('drop', (e) => {
  e.preventDefault()
  clearTimer('release')
  st.dragging = false
  st.dropped = true
  const h = hitAt(e.clientX, e.clientY)
  const paths = [...e.dataTransfer.files].map((f) => dw.pathOf(f)).filter(Boolean)
  if (!h || !paths.length || st.phase !== 'ready') return hide()
  run(h.seg, paths)
})

// ---------- เมาส์ (เปิดด้วยคีย์ลัด แล้วเลือกไฟล์จากกลางวง) ----------
document.addEventListener('mousemove', (e) => { if (!st.dragging) hover(e.clientX, e.clientY) })
document.addEventListener('click', (e) => {
  if (e.target.closest('#center')) return
  if (st.phase !== 'ready' || !st.files) return
  const h = hitAt(e.clientX, e.clientY)
  if (h) run(h.seg, st.files.map((f) => f.path))
})
$('center').addEventListener('click', async () => {
  if (st.phase === 'done' && st.last) { dw.send('reveal', st.last); return hide() }
  if (st.phase === 'idle') {
    st.picking = true
    const files = await dw.invoke('wheel:pick')
    st.picking = false
    if (!files.length) return
    useFiles(files)
    return
  }
  if (st.phase !== 'busy') hide()
})
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.phase !== 'busy') hide() })

// ---------- จาก main ----------
function useFiles(files) {
  st.files = files
  $('thumb').src = files[0]?.thumb || ''
  setup(files.map((f) => f.kind), files.length)
}

dw.on('wheel:open', ({ via }) => {
  $('wrap').classList.remove('frost')
  for (const k of Object.keys(st.timers)) clearTimer(k)
  Object.assign(st, { via, held: via === 'gesture', dropped: false, dragging: false, kind: null, count: 0, files: null, hot: null, last: null, rings: { inner: [], outer: [] } })
  draw()
  setPhase('idle')
  if (via === 'gesture') {
    // ยังไม่แสดง: รอ dragenter (= กำลังลากไฟล์จริง) จนกว่าจะปล่อยปุ่มขวา (wheel:release ปิดให้)
    // เดิมจับเวลา 600 ms — เครื่องช้า dragenter มาไม่ทัน วงจึงไม่ขึ้น · ตั้งเวลาไว้กันค้างเท่านั้น
    st.phase = 'probe'
    document.body.className = 'probe'
    later('probe', 15000, hide)
  } else { say('Drop a file', 'or click to choose', 'drop'); $('center').focus() }
})
// พื้นกระจกฝ้าจาก main (ภาพหน้าจอใต้วงกลม)
dw.on('wheel:frost', ({ url, left, top, w, h }) => {
  const im = $('frostImg')
  im.onload = () => $('wrap').classList.add('frost')
  // #frost อยู่ที่ (10,10) ในหน้าต่าง → เลื่อนภาพกลับ
  Object.assign(im.style, { left: `${left - 10}px`, top: `${top - 10}px`, width: `${w}px`, height: `${h}px` })
  im.src = url
})
// ไฟล์ที่เลือกอยู่ใน Explorer/Finder (มาถึงหลังเปิดวงไม่กี่ร้อย ms)
dw.on('wheel:files', (files) => {
  if (st.dragging || st.phase !== 'idle' || !files?.length) return
  useFiles(files)
})
// ระหว่างคลิกขวาค้าง: main ส่งตำแหน่งเมาส์มาให้ (หน้าต่างนี้ไม่ได้รับ mousemove เพราะแอปอื่นจับเมาส์อยู่)
dw.on('wheel:pointer', ({ x, y }) => { if (!st.dragging) hover(x, y) })
dw.on('wheel:release', ({ x, y }) => {
  st.held = false
  // ถ้าเป็นการลากไฟล์ด้วยปุ่มขวา drop จะมาก่อน/หลัง → รอให้ drop จัดการ
  // กำลังลากไฟล์อยู่ (dragenter มาแล้ว) รอได้ถึง 1.2 วิ — เครื่องช้า drop มาช้า เดิมรอ 160 ms แล้วปิดไปก่อน
  later('release', st.dragging ? 1200 : 160, () => {
    if (st.dropped || st.phase === 'busy' || st.phase === 'done') return
    if (st.phase === 'probe') return hide()
    const h = st.phase === 'ready' && st.files ? hitAt(x, y) : null
    if (h) run(h.seg, st.files.map((f) => f.path))
    else hide()
  })
})
dw.on('wheel:blur', () => {
  if (st.picking || st.dragging || st.via === 'gesture') return
  if (st.phase === 'idle' || st.phase === 'ready') hide()
})
