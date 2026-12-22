# DropWheel

A floating radial menu for files, for Windows and macOS. Drag a file onto the wheel to convert it, make it smaller, crop it, put it on a backdrop or zip it. Results are saved next to the original; the original is never changed.

![The wheel](docs/wheel.png)

## Download and install

Get the latest build from **[Releases](../../releases/latest)**.

| Computer | File |
|---|---|
| Windows 10 / 11 | `DropWheel-x.y.z-win-x64.exe` (installer) |
| Windows 11 with **Smart App Control** on | `DropWheel-x.y.z-win-x64-portable.zip` |
| Mac with Apple chip (M1–M4) | `DropWheel-x.y.z-mac-arm64.dmg` |
| Mac with Intel chip | `DropWheel-x.y.z-mac-x64.dmg` |

The app is not signed with a paid certificate, so the system warns on first launch:

- **Windows:** "Windows protected your PC" → **More info** → **Run anyway**. Then follow the installer.
- **Windows with Smart App Control:** SAC blocks the installer and has no "Run anyway". Use the **portable zip** instead: extract the whole folder (e.g. to `Documents\DropWheel`) and run `DropWheel.exe`. It runs the unmodified Electron runtime, which SAC allows. To update, quit from the tray and replace the folder.
- **macOS:** open the `.dmg`, drag DropWheel to Applications. If macOS says the app "is damaged" or "can't be opened", open Terminal and run:
  ```
  xattr -cr /Applications/DropWheel.app
  ```
  then open it again (right-click → Open the first time).

DropWheel lives in the tray (Windows, bottom-right) or the menu bar (macOS). There is no window until you call the wheel.

## How to use

### Open the wheel

| How | Windows | macOS |
|---|---|---|
| **Right-drag a file**: press the right mouse button **on a file**, keep holding and drag. The wheel appears where you pressed; drop the file on an action. | ✓ | – |
| **Shortcut**: select files in Explorer / Finder, press the shortcut. The wheel opens with those files; click an action. | Ctrl + Shift + Space | ⌘ + ⇧ + Space |
| **Tray / menu-bar icon**: then drop a file on the wheel, or click the centre to choose one. | click the icon | icon → Open wheel |

- A right-click or right-drag on empty space does nothing special; the normal menu shows as usual.
- Cancel: release on the centre, press Esc, or move away.
- After saving, click the centre to show the new file in its folder.
- macOS asks once to let DropWheel control Finder. Allow it, so the shortcut can read your selection.

### Actions

**Outer ring = convert. Inner ring = tools.** Point at a petal; the centre says what you will get.

| You give it | Convert to | Tools |
|---|---|---|
| An image (JPG, PNG, WEBP, AVIF, TIFF, GIF, HEIC) | JPG · PNG · WEBP · AVIF · TIFF · PDF | Compress · Clean · Half · Crop · Backdrop · Zip |
| A PDF | PNG · JPG (one per page) · TXT | Split · Zip |
| A text file (TXT, MD, CSV, JSON, HTML) | PDF | Zip |
| Word, PowerPoint, Excel (DOC/DOCX/RTF/ODT, PPT/PPTX/ODP, XLS/XLSX/ODS) | PDF | Zip |
| Several images / PDFs | (each file) | Merge into one PDF · Zip |
| Anything else, folders, or a mix | – | Zip |

- **Compress**: smaller file, same format. **Clean**: removes location and camera data. **Half**: 50 % size.
- **Crop** and **Backdrop** open an editor window (one image at a time). Backdrop offers solid colours, gradients, or a blurred copy of the photo itself (adjust Blur and Darken).
- **Zip**: one item → `name.zip`; several items or folders → `Archive.zip` next to the first one.
- HEIC can be read but not written; HEIC results are saved as JPG.
- **Office → PDF** uses Microsoft Word / PowerPoint / Excel if installed (the PDF looks exactly as in Office), otherwise LibreOffice. Without either, the wheel says which one to install. Each file takes a few seconds. On macOS, allow DropWheel to control the Office app the first time.

### Tray menu

- **Right-drag to open**: turn the right-drag gesture on or off.
- **Frosted glass background** (Windows): the wheel shows a blurred view of what is behind it. Turn off for a solid wheel.
- **Launch at login**.
- **Quit DropWheel**.

## Build from source

Requires Node.js 20+.

```
npm install
npm start                                     # run
npx electron test/smoke.js <empty folder>     # conversion tests
npx electron test/lock.js  <empty folder>     # files are not left locked
npx electron test/zip.js   <empty folder>     # zip
npx electron test/office.js <empty folder>    # Word/PowerPoint/Excel → PDF (needs Office, Windows)
```

Installers are built by GitHub Actions (`.github/workflows/release.yml`): push a tag such as `v0.2.0` and the Windows `.exe` and both macOS `.dmg` files are attached to a new Release. To build locally: `npx electron-builder --win` on Windows, `npx electron-builder --mac` on a Mac.

---

## วิธีใช้ (ภาษาไทย)

1. ดาวน์โหลดไฟล์ติดตั้งจากหน้า **Releases**: Windows ใช้ `.exe`, Mac ชิป Apple ใช้ `mac-arm64.dmg`, Mac ชิป Intel ใช้ `mac-x64.dmg`
   - ถ้า Windows เปิด **Smart App Control** ไว้ (บล็อก .exe และไม่มีปุ่ม Run anyway) ให้โหลด `win-x64-portable.zip` แตกไฟล์ทั้งโฟลเดอร์ไว้ที่เดียว (เช่น Documents\DropWheel) แล้วเปิด `DropWheel.exe`
2. ตอนเปิดครั้งแรก ระบบจะเตือนเพราะแอปไม่มีใบรับรองแบบเสียเงิน
   - Windows: กด **More info** แล้วกด **Run anyway**
   - Mac: ถ้าขึ้นว่าแอปเสีย ให้รัน `xattr -cr /Applications/DropWheel.app` ใน Terminal แล้วเปิดใหม่
3. **เปิดวงกลม** ได้ 3 ทาง
   - คลิกขวาค้าง **บนไฟล์** แล้วลาก วงกลมขึ้นตรงจุดที่กด ลากไปปล่อยบนช่องที่ต้องการ (Windows) ถ้าคลิกขวาบนพื้นที่ว่างจะไม่มีวงกลมขึ้น
   - เลือกไฟล์ไว้ แล้วกด Ctrl+Shift+Space (Mac: ⌘⇧Space) แล้วคลิกช่องที่ต้องการ
   - คลิกไอคอนที่ถาด แล้วลากไฟล์มาวาง หรือคลิกกลางวงเพื่อเลือกไฟล์
4. ไฟล์ Word, PowerPoint, Excel แปลงเป็น PDF ได้ (ใช้ Office ในเครื่อง ถ้าไม่มีใช้ LibreOffice)
5. **วงนอก** = แปลงชนิดไฟล์ · **วงใน** = เครื่องมือ (บีบขนาด, ลบข้อมูลตำแหน่ง/กล้อง, ย่อครึ่ง, ครอป, ใส่พื้นหลัง, แยก/รวม PDF, Zip)
6. ไฟล์ที่ได้จะอยู่ข้างไฟล์เดิมเสมอ ไม่ทับไฟล์เดิม เสร็จแล้วคลิกกลางวงเพื่อเปิดโฟลเดอร์
