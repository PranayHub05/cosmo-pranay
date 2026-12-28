// A small PNG writer for text on white: few colours, so few bytes. Mupdf's own files are four times the size.
import { crc32, deflateSync } from 'node:zlib'

const chunk = (type, data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length); return out }
const SIGN = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
/** 0..255 to one of `n` steps. */
const step = (v, n) => Math.round(Math.round(v / 255 * (n - 1)) * 255 / (n - 1))

/** `rgb`: three bytes a pixel, row after row. Fewer steps of each colour until there are no more than 256 of them in all. */
export function png({ width, height, rgb }) {
  for (const n of [16, 8, 6]) {
    const palette = new Map(), index = Buffer.alloc(width * height), ease = Uint8Array.from({ length: 256 }, (_, v) => step(v, n))
    let fits = true
    for (let i = 0, p = 0; p < index.length; i += 3, p++) {
      const c = ease[rgb[i]] << 16 | ease[rgb[i + 1]] << 8 | ease[rgb[i + 2]]
      let at = palette.get(c)
      if (at === undefined) { if (palette.size === 256) { fits = false; break } palette.set(c, at = palette.size) }
      index[p] = at
    }
    if (!fits) continue
    const bits = palette.size <= 2 ? 1 : palette.size <= 4 ? 2 : palette.size <= 16 ? 4 : 8, line = Math.ceil(width * bits / 8), raw = Buffer.alloc((line + 1) * height)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw[y * (line + 1) + 1 + (x * bits >> 3)] |= index[y * width + x] << 8 - bits - x * bits % 8
    const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = bits; head[9] = 3
    return Buffer.concat([SIGN, chunk('IHDR', head), chunk('PLTE', Buffer.from([...palette.keys()].flatMap(c => [c >> 16, c >> 8 & 255, c & 255]))), chunk('IDAT', deflateSync(raw, { level: 7 })), chunk('IEND', Buffer.alloc(0))])
  }
}
