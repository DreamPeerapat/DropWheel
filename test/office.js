// ทดสอบ Word / PowerPoint / Excel → PDF (ต้องมี Office หรือ LibreOffice ในเครื่อง)
// สร้างไฟล์ทดสอบด้วย Office เอง แล้วแปลงผ่าน ops.run แล้วตรวจว่าได้ PDF จริง + ลบต้นฉบับได้
const { app } = require('electron')
const fs = require('fs'), path = require('path')
const { execFileSync } = require('child_process')
const dir = process.argv[process.argv.length - 1]
const make = {
  docx: `$a=New-Object -ComObject Word.Application;$d=$a.Documents.Add();$d.Content.Text='ทดสอบภาษาไทย Word';$d.SaveAs2($env:F,16);$d.Close();$a.Quit()`,
  pptx: `$a=New-Object -ComObject PowerPoint.Application;$p=$a.Presentations.Add(0);$s=$p.Slides.Add(1,1);$s.Shapes[1].TextFrame.TextRange.Text='ทดสอบสไลด์';$p.SaveAs($env:F,24);$p.Close();if($a.Presentations.Count -eq 0){$a.Quit()}`,
  xlsx: `$a=New-Object -ComObject Excel.Application;$a.DisplayAlerts=$false;$b=$a.Workbooks.Add();$b.Sheets[1].Cells[1,1].Value2='ทดสอบตาราง';$b.Sheets[1].Cells[2,1].Value2=123;$b.SaveAs($env:F,51);$b.Close();$a.Quit()`,
}
app.whenReady().then(async () => {
  const ops = require('../src/ops')
  let bad = 0
  for (const [ext, ps] of Object.entries(make)) {
    const src = path.join(dir, `ทดสอบ.${ext}`)
    try {
      execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { env: { ...process.env, F: src }, windowsHide: true })
      const t = Date.now()
      const [out] = await ops.run({ op: 'convert', target: 'pdf', paths: [src] })
      const head = fs.readFileSync(out).subarray(0, 5).toString()
      fs.renameSync(src, src + '.moved') // ต้นฉบับไม่ค้าง
      console.log(ext, '→', path.basename(out), head === '%PDF-' ? 'OK' : 'NOT PDF', fs.statSync(out).size, 'bytes', Date.now() - t, 'ms')
      if (head !== '%PDF-') bad++
    } catch (e) { bad++; console.log(ext, 'FAILED', e.message) }
  }
  console.log(bad ? 'FAILED' : 'ALL PASSED')
  app.quit()
})
