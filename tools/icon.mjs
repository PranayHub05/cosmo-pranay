// Draws the app's icon, desktop/icon.ico, from the one the page has: npx electron tools/icon.mjs
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const file = path => fileURLToPath(new URL(path, import.meta.url)), SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
app.whenReady().then(async () => {
  const page = new BrowserWindow({ show: false }).webContents, svg = `data:image/svg+xml;base64,${readFileSync(file('../web/app/icon.svg')).toString('base64')}`
  await page.loadURL('about:blank')
  const pictures = (await page.executeJavaScript(`(async () => { const image = new Image(); image.src = ${JSON.stringify(svg)}; await image.decode()
    return ${JSON.stringify(SIZES)}.map(n => { const c = document.createElement('canvas'); c.width = c.height = n; const pen = c.getContext('2d'); pen.imageSmoothingQuality = 'high'; pen.drawImage(image, 0, 0, n, n); return c.toDataURL('image/png') }) })()`)).map(url => Buffer.from(url.split(',')[1], 'base64'))
  // An icon file is a list of pictures: a head, a line for each with its size and where it begins, then the pictures.
  const head = Buffer.alloc(6 + 16 * SIZES.length); let at = head.length
  head.writeUInt16LE(1, 2); head.writeUInt16LE(SIZES.length, 4)
  pictures.forEach((png, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = SIZES[i] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12); at += png.length })
  writeFileSync(file('../desktop/icon.ico'), Buffer.concat([head, ...pictures]))
  app.exit(0)
})
