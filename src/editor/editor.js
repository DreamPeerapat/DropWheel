// หน้าต่างแก้ภาพ: mode=crop (ครอป) หรือ mode=bg (ใส่พื้นหลัง)
const mode = new URLSearchParams(location.search).get('mode') === 'bg' ? 'bg' : 'crop'
const $ = (id) => document.getElementById(id)
const cv = $('cv')
const ctx = cv.getContext('2d')
const panel = $('panel')
const img = new Image()
let W = 0
let H = 0
let view = { k: 1, w: 0, h: 0 } // ขนาดที่แสดง (css px) และอัตราส่วนภาพจริง → จอ
const dpr = () => window.devicePixelRatio || 1
const clamp = (v, a, b) => Math.min(Math.max(v, a), b)

function status(text, out) {
  const s = $('status')
  s.textContent = text
  if (out) {
    s.append(' · ')
    const a = document.createElement('a')
    a.className = 'link'
    a.textContent = 'Show in folder'
    a.onclick = () => dw.send('reveal', out)
    s.append(a)
  }
}

function fit(cw, ch) {
  const box = $('stage').getBoundingClientRect()
  const k = Math.min((box.width - 32) / cw, (box.height - 32) / ch, 4)
  view = { k, w: Math.round(cw * k), h: Math.round(ch * k) }
  cv.style.width = `${view.w}px`
  cv.style.height = `${view.h}px`
  cv.width = Math.round(view.w * dpr())
  cv.height = Math.round(view.h * dpr())
}

function chips(label, items, current, onPick) {
  const g = document.createElement('div')
  g.className = 'group'
  g.innerHTML = `<span class="label">${label}</span><div class="chips"></div>`
  const box = g.querySelector('.chips')
  for (const [value, text] of items) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chip'
    b.textContent = text
    b.setAttribute('aria-pressed', String(value === current))
    b.onclick = () => {
      box.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'))
      b.setAttribute('aria-pressed', 'true')
      onPick(value)
    }
    box.appendChild(b)
  }
  return g
}
function slider(label, min, max, value, unit, onInput) {
  const g = document.createElement('div')
  g.className = 'group'
  g.innerHTML = `<span class="label">${label}</span><div class="row"><input type="range" min="${min}" max="${max}" value="${value}"><span class="val"></span></div>`
  const input = g.querySelector('input')
  const val = g.querySelector('.val')
  const show = () => { val.textContent = `${input.value}${unit}` }
  input.oninput = () => { show(); onInput(Number(input.value)) }
  show()
  return g
}

// ======================= ครอป =======================
const RATIOS = [[0, 'Free'], [1, '1:1'], [4 / 3, '4:3'], [3 / 4, '3:4'], [16 / 9, '16:9'], [9 / 16, '9:16']]
let ratio = 0
let rect = { x: 0, y: 0, w: 0, h: 0 }
let drag = null
let inW
let inH

function largest(r) {
  if (!r) return { x: 0, y: 0, w: W, h: H }
  let w = W
  let h = w / r
  if (h > H) { h = H; w = h * r }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h }
}
function syncInputs() {
  inW.value = Math.round(rect.w)
  inH.value = Math.round(rect.h)
}
function handles() {
  const { x, y, w, h } = rect
  const list = [['nw', x, y], ['ne', x + w, y], ['sw', x, y + h], ['se', x + w, y + h]]
  if (!ratio) list.push(['n', x + w / 2, y], ['s', x + w / 2, y + h], ['w', x, y + h / 2], ['e', x + w, y + h / 2])
  return list
}
function drawCrop() {
  const s = view.k * dpr()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, cv.width, cv.height)
  ctx.setTransform(s, 0, 0, s, 0, 0)
  ctx.drawImage(img, 0, 0, W, H)
  ctx.fillStyle = 'rgba(0,0,0,.55)'
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.rect(rect.x, rect.y, rect.w, rect.h)
  ctx.fill('evenodd')
  const px = 1 / s
  ctx.strokeStyle = 'rgba(255,255,255,.45)'
  ctx.lineWidth = px
  for (let i = 1; i < 3; i++) {
    ctx.beginPath()
    ctx.moveTo(rect.x + (rect.w * i) / 3, rect.y); ctx.lineTo(rect.x + (rect.w * i) / 3, rect.y + rect.h)
    ctx.moveTo(rect.x, rect.y + (rect.h * i) / 3); ctx.lineTo(rect.x + rect.w, rect.y + (rect.h * i) / 3)
    ctx.stroke()
  }
  ctx.strokeStyle = '#e07a3f'
  ctx.lineWidth = 2 * px * dpr()
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
  ctx.fillStyle = '#ffffff'
  const hs = (8 * dpr()) / s
  for (const [, hx, hy] of handles()) ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs)
}
function toImg(e) {
  const b = cv.getBoundingClientRect()
  return { x: clamp((e.clientX - b.left) / view.k, 0, W), y: clamp((e.clientY - b.top) / view.k, 0, H) }
}
function cornerDrag(ax, ay, px, py) {
  // ลากมุม โดยยึดมุมตรงข้ามไว้ — ถ้าล็อกสัดส่วน ความสูงตามความกว้าง
  const dx = px >= ax ? 1 : -1
  const dy = py >= ay ? 1 : -1
  let w = Math.abs(px - ax)
  let h = Math.abs(py - ay)
  if (ratio) {
    const maxW = dx > 0 ? W - ax : ax
    const maxH = dy > 0 ? H - ay : ay
    w = Math.min(Math.max(w, h * ratio), maxW, maxH * ratio)
    h = w / ratio
  }
  w = Math.max(w, 4)
  h = Math.max(h, 4)
  rect = { x: dx > 0 ? ax : ax - w, y: dy > 0 ? ay : ay - h, w, h }
}
function setupCrop() {
  $('h').textContent = 'Crop'
  rect = largest(0)
  panel.append(chips('Aspect ratio', RATIOS, 0, (r) => { ratio = r; rect = largest(r); syncInputs(); drawCrop() }))
  const g = document.createElement('div')
  g.className = 'group'
  g.innerHTML = '<span class="label">Size (px)</span><div class="row"><input id="cw" type="number" min="1" aria-label="Width"><span class="muted">×</span><input id="ch" type="number" min="1" aria-label="Height"></div>'
  panel.append(g)
  inW = g.querySelector('#cw')
  inH = g.querySelector('#ch')
  const applySize = (which) => {
    let w = clamp(Number(inW.value) || 1, 1, W)
    let h = clamp(Number(inH.value) || 1, 1, H)
    if (ratio) {
      if (which === 'w') h = w / ratio
      else w = h * ratio
      if (w > W) { w = W; h = w / ratio }
      if (h > H) { h = H; w = h * ratio }
    }
    rect = { x: clamp(rect.x, 0, W - w), y: clamp(rect.y, 0, H - h), w, h }
    syncInputs()
    drawCrop()
  }
  inW.onchange = () => applySize('w')
  inH.onchange = () => applySize('h')
  syncInputs()

  cv.addEventListener('pointerdown', (e) => {
    const p = toImg(e)
    const tol = 12 / view.k
    const hit = handles().find(([, hx, hy]) => Math.abs(hx - p.x) < tol && Math.abs(hy - p.y) < tol)
    const r = { ...rect }
    if (hit) drag = { type: hit[0], r }
    else if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) drag = { type: 'move', r, p }
    else drag = { type: 'new', ax: p.x, ay: p.y }
    cv.setPointerCapture(e.pointerId)
  })
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return
    const p = toImg(e)
    const r = drag.r
    if (drag.type === 'move') {
      rect = { ...r, x: clamp(r.x + p.x - drag.p.x, 0, W - r.w), y: clamp(r.y + p.y - drag.p.y, 0, H - r.h) }
    } else if (drag.type === 'new') {
      cornerDrag(drag.ax, drag.ay, p.x, p.y)
    } else if (drag.type.length === 2) {
      const ax = drag.type.includes('w') ? r.x + r.w : r.x
      const ay = drag.type.includes('n') ? r.y + r.h : r.y
      cornerDrag(ax, ay, p.x, p.y)
    } else {
      let { x, y, w, h } = r
      if (drag.type === 'n') { h = Math.max(4, r.y + r.h - p.y); y = r.y + r.h - h }
      if (drag.type === 's') h = Math.max(4, p.y - r.y)
      if (drag.type === 'w') { w = Math.max(4, r.x + r.w - p.x); x = r.x + r.w - w }
      if (drag.type === 'e') w = Math.max(4, p.x - r.x)
      rect = { x, y, w, h }
    }
    syncInputs()
    drawCrop()
  })
  const end = () => { drag = null }
  cv.addEventListener('pointerup', end)
  cv.addEventListener('pointercancel', end)

  $('reset').onclick = () => { rect = largest(ratio); syncInputs(); drawCrop() }
  $('save').onclick = async () => {
    $('save').disabled = true
    status('Saving…')
    try {
      const out = await dw.invoke('editor:crop', { left: rect.x, top: rect.y, width: rect.w, height: rect.h })
      status(`Saved ${out.split(/[\\/]/).pop()}`, out)
    } catch (e) {
      status(`Could not save: ${String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
    } finally {
      $('save').disabled = false
    }
  }
  return () => { fit(W, H); drawCrop() }
}

// ======================= ใส่พื้นหลัง =======================
// 'blur' = ใช้ภาพตัวเองขยายเต็มกรอบแล้วเบลอเป็นพื้นหลัง
const BGS = [
  'blur', '#ffffff', '#f1ede6', '#e6ddd0', '#d8e2ea', '#dde6d6', '#1c1c1e',
  ['#f6d365', '#fda085'], ['#a1c4fd', '#c2e9fb'], ['#fbc2eb', '#a6c1ee'],
  ['#84fab0', '#8fd3f4'], ['#ff9a9e', '#fecfef'], ['#30cfd0', '#330867'],
]
const BG_RATIOS = [[0, 'Fit'], [1, '1:1'], [4 / 3, '4:3'], [16 / 9, '16:9'], [9 / 16, '9:16']]
const DEF = { bg: 0, pad: 10, radius: 3, shadow: 40, ratio: 0, blur: 5, dim: 10 }
let opt = { ...DEF }

function compose(target, scale) {
  const M = Math.max(W, H)
  const pad = (opt.pad / 100) * M
  let cw = W + 2 * pad
  let ch = H + 2 * pad
  if (opt.ratio) {
    if (cw / ch < opt.ratio) cw = ch * opt.ratio
    else ch = cw / opt.ratio
  }
  target.width = Math.round(cw * scale)
  target.height = Math.round(ch * scale)
  const c = target.getContext('2d')
  c.setTransform(scale, 0, 0, scale, 0, 0)
  const bg = BGS[opt.bg]
  if (bg === 'blur') {
    // วาดในพิกเซลจริง (ไม่พึ่ง transform) ขยายภาพเกินขอบเท่ารัศมีเบลอ ขอบจะได้ไม่จางเป็นโปร่งใส
    const tw = target.width
    const th = target.height
    const r = (opt.blur / 100) * Math.max(tw, th)
    const k = Math.max((tw + 4 * r) / W, (th + 4 * r) / H)
    c.save()
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = '#808080'
    c.fillRect(0, 0, tw, th)
    c.filter = r > 0 ? `blur(${r}px)` : 'none'
    c.drawImage(img, (tw - W * k) / 2, (th - H * k) / 2, W * k, H * k)
    c.filter = 'none'
    if (opt.dim) { c.fillStyle = `rgba(0,0,0,${opt.dim / 100})`; c.fillRect(0, 0, tw, th) }
    c.restore()
  } else if (Array.isArray(bg)) {
    const g = c.createLinearGradient(0, 0, cw, ch)
    g.addColorStop(0, bg[0])
    g.addColorStop(1, bg[1])
    c.fillStyle = g
  } else {
    c.fillStyle = bg
  }
  if (bg !== 'blur') c.fillRect(0, 0, cw, ch)
  const x = (cw - W) / 2
  const y = (ch - H) / 2
  const rr = (opt.radius / 100) * Math.min(W, H)
  const s = opt.shadow / 100
  if (s > 0 && pad > 0) {
    c.save()
    c.shadowColor = `rgba(0,0,0,${0.12 + 0.3 * s})`
    c.shadowBlur = s * 0.06 * M * scale
    c.shadowOffsetY = s * 0.02 * M * scale
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.roundRect(x, y, W, H, rr)
    c.fill()
    c.restore()
  }
  c.save()
  c.beginPath()
  c.roundRect(x, y, W, H, rr)
  c.clip()
  c.drawImage(img, x, y, W, H)
  c.restore()
  return { cw, ch }
}
function drawBg() {
  const probe = document.createElement('canvas')
  const { cw, ch } = compose(probe, 0.01) // หาขนาดผลลัพธ์ก่อน
  fit(cw, ch)
  compose(cv, view.k * dpr())
  cv.style.width = `${view.w}px`
  cv.style.height = `${view.h}px`
  $('file').textContent = `${$('file').dataset.name} · output ${Math.round(cw)}×${Math.round(ch)} px`
}
function setupBg() {
  $('h').textContent = 'Backdrop'
  const g = document.createElement('div')
  g.className = 'group'
  g.innerHTML = '<span class="label">Background</span><div class="swatches"></div>'
  const box = g.querySelector('.swatches')
  BGS.forEach((bg, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'sw'
    if (bg === 'blur') {
      b.classList.add('sw-blur')
      const t = document.createElement('span')
      t.style.backgroundImage = `url(${img.src})`
      b.appendChild(t)
      b.setAttribute('aria-label', 'Blurred photo')
      b.title = 'Blurred photo'
    } else {
      b.style.background = Array.isArray(bg) ? `linear-gradient(135deg, ${bg[0]}, ${bg[1]})` : bg
      b.setAttribute('aria-label', `Background ${i + 1}`)
    }
    b.setAttribute('aria-pressed', String(i === opt.bg))
    b.onclick = () => {
      box.querySelectorAll('.sw').forEach((s) => s.setAttribute('aria-pressed', 'false'))
      b.setAttribute('aria-pressed', 'true')
      opt.bg = i
      blurBox.hidden = bg !== 'blur'
      drawBg()
    }
    box.appendChild(b)
  })
  const sliders = () => [
    slider('Padding', 0, 40, opt.pad, '%', (v) => { opt.pad = v; drawBg() }),
    slider('Corner radius', 0, 20, opt.radius, '%', (v) => { opt.radius = v; drawBg() }),
    slider('Shadow', 0, 100, opt.shadow, '%', (v) => { opt.shadow = v; drawBg() }),
  ]
  const ratioChips = () => chips('Aspect ratio', BG_RATIOS, opt.ratio, (r) => { opt.ratio = r; drawBg() })
  // ตัวปรับของพื้นหลังเบลอ แสดงเฉพาะตอนเลือกแบบเบลอ
  const blurBox = document.createElement('div')
  blurBox.className = 'sub'
  blurBox.hidden = BGS[opt.bg] !== 'blur'
  blurBox.append(
    slider('Blur', 0, 15, opt.blur, '', (v) => { opt.blur = v; drawBg() }),
    slider('Darken', 0, 60, opt.dim, '%', (v) => { opt.dim = v; drawBg() }),
  )
  panel.append(g, blurBox, ...sliders(), ratioChips())

  $('reset').onclick = () => {
    opt = { ...DEF }
    panel.replaceChildren()
    setupBg()
    drawBg()
  }
  $('save').onclick = async () => {
    $('save').disabled = true
    status('Saving…')
    try {
      const out = document.createElement('canvas')
      compose(out, 1)
      const blob = await new Promise((r) => out.toBlob(r, 'image/png'))
      const path = await dw.invoke('editor:saveBg', new Uint8Array(await blob.arrayBuffer()))
      status(`Saved ${path.split(/[\\/]/).pop()}`, path)
    } catch (e) {
      status(`Could not save: ${String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
    } finally {
      $('save').disabled = false
    }
  }
  return drawBg
}

// ======================= เริ่ม =======================
;(async () => {
  status('Opening…')
  try {
    const data = await dw.invoke('editor:load')
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Cannot open image')); img.src = data.dataUrl })
    W = data.width
    H = data.height
    $('file').dataset.name = data.name
    $('file').textContent = `${data.name} · ${W}×${H} px`
    const redraw = mode === 'bg' ? setupBg() : setupCrop()
    redraw()
    new ResizeObserver(() => redraw()).observe($('stage'))
    status('')
  } catch (e) {
    status(`Cannot open image: ${e.message || e}`)
  }
})()
