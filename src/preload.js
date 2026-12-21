// สะพานระหว่างหน้าจอกับ main process — เปิดเฉพาะช่องที่ใช้
const { contextBridge, ipcRenderer, webUtils } = require('electron')

const SEND = ['wheel:hide', 'reveal', 'worker:ready', 'worker:done']
const INVOKE = ['wheel:pick', 'wheel:run', 'editor:load', 'editor:crop', 'editor:saveBg']
const ON = ['wheel:open', 'wheel:blur', 'wheel:files', 'wheel:pointer', 'wheel:release', 'wheel:frost', 'worker:job']

contextBridge.exposeInMainWorld('dw', {
  send: (ch, ...a) => { if (SEND.includes(ch)) ipcRenderer.send(ch, ...a) },
  invoke: (ch, ...a) => (INVOKE.includes(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.reject(new Error('blocked'))),
  on: (ch, fn) => { if (ON.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a)) },
  pathOf: (file) => webUtils.getPathForFile(file),
  platform: process.platform,
})
