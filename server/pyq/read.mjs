// Reads one of GATE Overflow's topic-wise books: every question with its tags and its answer, and a picture of the
// question and of each option, cut out as printed. The books are made from web pages, so everything is where it says:
// a heading links to its question, small links are its tags, and each answer in the key links to the solution.
import * as mupdf from 'mupdf'
import { readFileSync } from 'node:fs'
import { png } from './png.mjs'

/** Pixels to a point, the part of a page that is print, and how many pixels a line may reach into the next. */
const K = 2.5, LEFT = 50, RIGHT = 561, TOP = 44, BOTTOM = 806, REACH = 8
const LETTERS = ['A', 'B', 'C', 'D', 'E']

/** What is printed where on a page: words, pictures, the boxes that formulas are drawn in, and links; without the codes to scan at its right edge. */
function layout(page) {
  const spans = [], drawn = [], CODE = 520, words = page.toStructuredText('preserve-images,preserve-whitespace,preserve-spans'), { blocks } = JSON.parse(words.asJSON())
  words.destroy()
  for (const b of blocks) {
    if (b.type === 'image') { if (b.bbox.x < CODE) drawn.push(b.bbox) }
    else for (const l of b.lines ?? []) if (l.text.trim()) spans.push({ ...l.bbox, text: l.text, bold: l.font?.weight === 'bold' })
  }
  const boxes = new mupdf.Device({ clipPath(path, _, at) { const [x, y, right, bottom] = path.getBounds(null, at); path.destroy(); if (right - x < 520 && x < CODE) drawn.push({ x, y, w: right - x, h: bottom - y }) } })
  page.run(boxes, mupdf.Matrix.identity); boxes.close(); boxes.destroy()
  const links = page.getLinks().filter(l => l.isExternal()).map(l => ({ box: l.getBounds(), to: l.getURI() }))
  page.destroy() // the engine keeps what it isn't told to let go of
  return { spans, drawn, links }
}
const NUMBER = /^\d+\.\d+\.\d+$/, near = (s, y, by = 6) => Math.abs(s.y + s.h / 2 - y) < by, byX = (a, b) => a.x - b.x

/** The questions in order, each from just under its heading to just above its tags; and the answers by number. */
function outline(pages) {
  const questions = [], answers = new Map()
  pages.forEach(({ spans, links }, p) => {
    for (const { box: [x0, y0, x1, y1], to } of links) {
      const y = (y0 + y1) / 2, asked = /gateoverflow\.in\/(\d+)\/([\w-]*gate[\w-]*)/.exec(to)
      if (asked) {
        const head = /^(\d+\.\d+\.\d+)\s+(.*)$/.exec(spans.filter(s => s.bold && near(s, y)).sort(byX).map(s => s.text).join(' ').replace(/\s+/g, ' ').trim())
        if (head) questions.push({ id: Number(asked[1]), number: head[1], heading: head[2], from: [p, y1 + 3], to: null, tags: [] })
      } else if (to.includes('gateoverflow.in/tag/') && y1 - y0 < 9.6 && questions.length) { // the larger ones are headings of sections
        const q = questions.at(-1)
        q.to ??= [p, y0 - 1]
        if (q.to[0] === p && y0 - q.to[1] < 16) q.tags.push(decodeURIComponent(decodeURIComponent(to.split('/tag/')[1])))
      }
    }
    // The key: a number, its answer, the next number. The answer links to the solution.
    for (const s of spans) if (!s.bold && NUMBER.test(s.text.trim())) {
      const y = s.y + s.h / 2, row = spans.filter(o => near(o, y) && o.x > s.x).sort(byX), next = row.findIndex(o => NUMBER.test(o.text.trim())), end = next < 0 ? 600 : row[next].x
      const cell = by => spans.filter(o => near(o, y, by) && o.x > s.x && o.x < end && !NUMBER.test(o.text.trim())).sort((a, b) => (near(a, b.y + b.h / 2, 4) ? a.x - b.x : a.y - b.y)).map(o => o.text).join('').trim(), line = cell(6), whole = line && !line.endsWith(':')
      // "33.0 : 34.0" may not fit beside its number: then half of it stands a little above, half a little below.
      answers.set(s.text.trim(), { key: whole ? line : cell(13), solution: links.find(l => /gateoverflow\.in\/\d+(#\d+)?$/.test(l.to) && Math.abs((l.box[1] + l.box[3]) / 2 - y) < (whole ? 6 : 13) && l.box[0] > s.x && l.box[0] < end)?.to })
    }
  })
  return { questions, answers }
}

/**
 * The letters in front of the options: the last A, B, C and D of a question, as an earlier list may have letters too.
 * Each stands beside the one before it, or below another at the same distance from the edge; a lone "E." in a sentence doesn't.
 * Some books have them in small letters or as 1 to 4. `more` are letters past E: then something else is listed there.
 */
const LISTS = [/[A-H]/, /[a-h]/, /[1-4]/]
function optionsOf(q, pages, [letter, ...others] = LISTS) {
  const found = {}
  for (let p = q.from[0]; p <= q.to[0]; p++) {
    const own = pages[p].spans.filter(s => (p > q.from[0] || s.y >= q.from[1] - 2) && (p < q.to[0] || s.y + s.h <= q.to[1] + 3))
    for (const s of own) {
      const said = s.text.trim(), alone = said.length === 1 && letter.test(said), dot = alone ? own.find(o => /^[.)]\s*$/.test(o.text) && Math.abs(o.y - s.y) < 2 && o.x > s.x && o.x - s.x < 14) : /^\(?\w[.)]$/.test(said) && letter.test(said) && s
      if (!dot || own.some(o => o !== s && near(o, s.y + s.h / 2, 3) && o.x < s.x && o.x + o.w > s.x - 9)) continue // words just before it: part of a sentence
      const c = letter.exec(said)[0], at = /\d/.test(c) ? LETTERS[c - 1] : c.toUpperCase();
      (found[at] ??= []).push({ span: s, dot, letter: at, p, x: s.x, y: s.y, h: s.h, mid: s.y + s.h / 2, after: dot === s ? s.x + s.w + 1 : dot.x + Math.min(dot.w, 6) })
    }
  }
  const order = (a, b) => a.p - b.p || a.y - b.y || a.x - b.x, last = (found.A ?? []).sort(order).at(-1), marks = last ? [last] : []
  if (last) for (const at of 'BCDEFGH') {
    const fits = m => { const b = marks.at(-1), beside = m.p === b.p && m.x > b.x + 40 && Math.abs(m.y - b.y) < 30; return beside || ((m.p > b.p || m.y > b.y - 30) && marks.some(o => Math.abs(o.x - m.x) < 4 && (m.p > o.p || m.y > o.y + 5))) }
    const next = (found[at] ?? []).filter(fits).sort(order)[0]
    if (!next) break
    marks.push(next)
  }
  return marks.length >= 4 ? marks : others.length ? optionsOf(q, pages, others) : []
}

/** One page as pixels, and where there is ink on it. */
function draw(doc, p) {
  const page = doc.loadPage(p), [, , w, h] = page.getBounds(), pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, Math.ceil(w * K), Math.ceil(h * K)], false)
  pix.clear(255)
  const device = new mupdf.DrawDevice(mupdf.Matrix.identity, pix)
  page.run(device, mupdf.Matrix.scale(K, K)); device.close(); device.destroy(); page.destroy()
  const width = pix.getWidth(), height = pix.getHeight(), rgb = Uint8Array.from(pix.getPixels())
  pix.destroy()
  const dark = (x, y) => { const i = (y * width + x) * 3; return rgb[i] < 216 || rgb[i + 1] < 216 || rgb[i + 2] < 216 }
  return { width, height, rgb, dark, white(x0, y0, x1, y1) { for (let y = Math.max(0, y0 * K | 0); y < Math.min(height, y1 * K); y++) rgb.fill(255, (y * width + (x0 * K | 0)) * 3, (y * width + Math.min(width, x1 * K | 0)) * 3) },
    /** How much ink a row of pixels has between two columns. */
    ink(y, x0, x1) { let n = 0; for (let x = x0; x < x1; x++) if (dark(x, y)) n++; return n } }
}

/** Cuts stretches of pages down to their ink and stacks them. `left` keeps the left edge, so that lines stay under each other. `start` and `end` are the strays at either cut. */
function cut(parts, sheet, left) {
  const boxes = parts.map(([p, x, y, right, bottom, start, end]) => {
    const s = sheet(p), [x0, top, x1, low] = [x, y, right, bottom].map(v => Math.round(v * K)), y0 = start ? top - REACH : top, w = Math.min(x1, s.width) - x0, h = Math.min(end ? low + REACH : low, s.height) - y0
    if (w <= 0 || h <= 0) return null
    const rgb = new Uint8Array(w * h * 3).fill(255), ink = (x, y) => { const i = (y * w + x) * 3; return rgb[i] < 216 || rgb[i + 1] < 216 || rgb[i + 2] < 216 }
    for (let y = 0; y < h; y++) {
      const v = y + y0, at = v * s.width + x0
      if ((!start || v >= top + REACH) && (!end || v < low - REACH)) rgb.set(s.rgb.subarray(at * 3, (at + w) * 3), y * w * 3)
      else for (let i = at; i < at + w; i++) if (v < top ? start.get(i) === 'below' : v >= low ? end.get(i) === 'above' : start?.get(i) !== 'above' && end?.get(i) !== 'below') rgb.set(s.rgb.subarray(i * 3, i * 3 + 3), (y * w + i - at) * 3)
    }
    const row = y => { for (let x = 0; x < w; x++) if (ink(x, y)) return true; return false }, column = (x, b, d) => { for (let y = b; y < d; y++) if (ink(x, y)) return true; return false }
    let a = 0, b = 0, c = w, d = h
    while (b < d && !row(b)) b++
    while (d > b && !row(d - 1)) d--
    if (b >= d) return null
    while (c > a && !column(c - 1, b, d)) c--
    if (!left) while (a < c && !column(a, b, d)) a++
    return { rgb, w, a, b, c, d }
  }).filter(Boolean)
  if (!boxes.length) return null
  const pad = 3, space = 12, width = Math.max(...boxes.map(x => x.c - x.a)) + pad * 2, height = boxes.reduce((n, x) => n + x.d - x.b, 0) + space * (boxes.length - 1) + pad * 2, rgb = new Uint8Array(width * height * 3).fill(255)
  let y = pad
  for (const { rgb: from, w, a, b, c, d } of boxes) { for (let r = b; r < d; r++, y++) rgb.set(from.subarray((r * w + a) * 3, (r * w + c) * 3), (y * width + pad) * 3); y += space }
  return { width, height, rgb }
}

/**
 * Where a row of options begins: above the tallest word, formula or picture on the lines their letters stand on. Of the blank between
 * that and what is printed before it, the middle of the widest stretch: the frame of a table is neither a word nor a formula.
 */
function startOf(row, q, { spans, drawn }, sheet) {
  const { p, x } = row[0], floor = p === q.from[0] ? q.from[1] : TOP, all = [...spans, ...drawn].filter(o => o.x + o.w > x - 2 && o.y + o.h > floor)
  const top = Math.min(...row.flatMap(m => [m.y, ...all.filter(o => o.x >= m.after - 3 && o.x < m.right && o.y <= m.mid && o.y + o.h >= m.mid).map(o => o.y)]))
  const before = Math.max(floor, ...all.filter(o => o.y + o.h / 2 < top && row.every(m => o.y + o.h < m.mid)).map(o => o.y + o.h))
  const s = sheet(p), x0 = Math.round(x * K) - 2, x1 = Math.round(RIGHT * K); let blank = 0, best = { blank, ink: Infinity }
  for (let y = Math.round(Math.max(top, before) * K); y >= Math.round(Math.min(top, before) * K); y--) {
    const ink = s.ink(y, x0, x1); blank = ink ? 0 : blank + 1
    if (blank > best.blank || (!best.blank && ink < best.ink)) best = { blank, ink, y: y + (blank >> 1) }
  }
  return [p, best.y / K, best.blank ? undefined : strays(s, best.y, x0, x1)]
}

/** Where no blank is left, ink that crosses the cut belongs to the side that has most of it: a bracket or the tail of a "g" may reach a little into the next line. Gives the pixels on the wrong side, with the side they belong to. Things that touch are parted by the cut. */
function strays(s, y, x0, x1) {
  const out = new Map(), seen = new Set(), w = s.width, line = y * w, near = i => [i - w - 1, i - w, i - w + 1, i - 1, i, i + 1, i + w - 1, i + w, i + w + 1], dark = i => i % w >= x0 && i % w < x1 && s.dark(i % w, i / w | 0)
  for (let first = line - w + x0; first < line + x1; first++) {
    if (seen.has(first) || !dark(first)) continue
    const piece = [first]; let top = first, bottom = first; seen.add(first)
    for (const i of piece) { top = Math.min(top, i); bottom = Math.max(bottom, i); for (const j of near(i)) if (!seen.has(j) && dark(j)) { seen.add(j); piece.push(j) } }
    const up = y - (top / w | 0), down = (bottom / w | 0) + 1 - y, side = up >= down ? 'above' : 'below'
    if (up < 1 || down < 1 || Math.min(up, down) >= REACH) continue
    for (const i of piece) if (up >= down ? i >= line : i < line) for (const j of near(i)) if ((up >= down ? j >= line : j < line) && (j === i || !dark(j))) out.set(j, side)
  }
  return out
}

/** Whether something is printed across the columns that options stand in: one that runs into its neighbour, or a note under them all. */
function across(rows, q, pages) {
  const letters = new Set(rows.flat().flatMap(m => [m.span, m.dot]))
  return rows.some((r, i) => {
    const { p } = r[0], from = Math.min(...r.map(m => m.y)) - 1, next = rows[i + 1]?.[0], to = next ? (next.p === p ? Math.min(...rows[i + 1].map(m => m.y)) - 1 : BOTTOM) : q.to[0] === p ? q.to[1] : BOTTOM
    const inside = o => o.y + o.h / 2 > from && o.y + o.h / 2 < to, column = o => r.findLast(m => o.x > m.after - 5)
    return pages[p].spans.some(o => inside(o) && !letters.has(o) && !column(o)) || [...pages[p].spans, ...pages[p].drawn].some(o => inside(o) && !letters.has(o) && column(o) && o.x + o.w > column(o).right + 5)
  })
}

const text = (q, pages) => { const out = []; for (let p = q.from[0]; p <= q.to[0]; p++) out.push(...pages[p].spans.filter(s => (p > q.from[0] || s.y >= q.from[1] - 2) && (p < q.to[0] || s.y + s.h <= q.to[1] + 3))); return out.map(s => s.text.trim()).join(' ').replace(/\s+/g, ' ') }

/** Everything of one book. `each` gets { id, number, heading, tags, key, solution, text, pictures: { q, A, B, … } | { whole } }. Before the first of them it goes through all pages, and says `turned` for each. */
export function read(file, each, { turned = () => {}, only = () => true } = {}) {
  const doc = mupdf.Document.openDocument(readFileSync(file), 'application/pdf'), pages = Array.from({ length: doc.countPages() }, (_, p) => { turned(); return layout(doc.loadPage(p)) }), { questions, answers } = outline(pages), sheets = new Map()
  const sheet = p => {
    if (!sheets.has(p)) {
      const s = draw(doc, p)
      for (const q of questions) if (q.from[0] === p) s.white(521.8, q.from[1] - 16, 596, q.from[1] + 26) // the code beside its heading
      sheets.set(p, s); if (p % 25 === 0) mupdf.emptyStore(); for (const old of sheets.keys()) if (old < p - 3) sheets.delete(old)
    }
    return sheets.get(p)
  }
  for (const q of questions) {
    if (!q.to || !only(q)) continue
    const spread = ([p0, y0, start], [p1, y1, end], x0 = LEFT, x1 = RIGHT) => Array.from({ length: p1 - p0 + 1 }, (_, i) => [p0 + i, x0, i ? TOP : y0, x1, p0 + i < p1 ? BOTTOM : y1, i ? undefined : start, p0 + i < p1 ? undefined : end]), answer = answers.get(q.number), marks = optionsOf(q, pages), pictures = {}
    const rows = []
    for (const m of marks) { const r = rows.at(-1); if (r && r[0].p === m.p && m.x > r.at(-1).x + 40 && Math.abs(m.y - r[0].y) < 30) r.push(m); else rows.push([m]) }
    for (const r of rows) r.forEach((m, k) => { m.right = (r[k + 1]?.x ?? RIGHT + 3) - 3 })
    const starts = rows.map(r => startOf(r, q, pages[r[0].p], sheet))
    if (rows.length) pictures.q = cut(spread(q.from, starts[0]), sheet, true)
    rows.forEach((r, i) => r.forEach(m => { pictures[m.letter] = cut(spread(starts[i], starts[i + 1] ?? q.to, m.after, m.right), sheet, false) }))
    // Without options to choose from, with one that came out empty, or with something across them: the question in one piece, as printed.
    const split = /^[A-E]\b/.test(answer?.key ?? '') && marks.length <= 5 && rows.length && !across(rows, q, pages) && marks.every(m => pictures[m.letter]) && pictures.q
    if (!split) { for (const k of Object.keys(pictures)) delete pictures[k]; pictures.whole = cut(spread(q.from, q.to), sheet, true) }
    each({ id: q.id, number: q.number, heading: q.heading, tags: q.tags, key: answer?.key ?? '', solution: answer?.solution ?? `https://gateoverflow.in/${q.id}`, text: text(q, pages), letters: marks.map(m => m.letter).join(''), pictures: Object.fromEntries(Object.entries(pictures).map(([k, v]) => [k, v && { width: v.width, height: v.height, png: png(v) }])) })
  }
  return questions.length
}
