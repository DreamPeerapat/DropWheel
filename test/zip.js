// ทดสอบ zip: ไฟล์เดียว · หลายไฟล์ + โฟลเดอร์ + ชื่อไทย + ชื่อซ้ำ · ลบต้นฉบับได้หลัง zip
const { app } = require('electron')
const fs = require('fs'), path = require('path')
const dir = process.argv[process.argv.length - 1]
app.whenReady().then(async () => {
  const ops = require('../src/ops')
  const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s) }
  w(path.join(dir, 'รายงาน.docx'), 'x'.repeat(5000))
  w(path.join(dir, 'a', 'note.txt'), 'hello')
  w(path.join(dir, 'a', 'sub', 'deep.txt'), 'deep')
  w(path.join(dir, 'b', 'note.txt'), 'second note')
  const one = await ops.run({ op: 'zip', paths: [path.join(dir, 'รายงาน.docx')] })
  const many = await ops.run({ op: 'zip', paths: [path.join(dir, 'รายงาน.docx'), path.join(dir, 'a'), path.join(dir, 'b'), path.join(dir, 'a', 'note.txt')] })
  const again = await ops.run({ op: 'zip', paths: [path.join(dir, 'a'), path.join(dir, 'b')] })
  console.log('OUT', [...one, ...many, ...again].map((p) => path.basename(p)).join(' | '))
  fs.renameSync(path.join(dir, 'รายงาน.docx'), path.join(dir, 'moved.docx'))
  console.log('SOURCE MOVABLE')
  app.quit()
})
