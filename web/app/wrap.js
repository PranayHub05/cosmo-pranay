// A question is a picture of print as wide as a book's page. On a phone that would be too small to read, so its lines are wrapped anew: words are cut out where
// there is a space, and set one after the other in the room there is. What isn't plain text, such as a table, a figure or a tall formula, stays in one piece.

/** Runs of true in a list of n, those closer than `near` as one: [from, to), in order. */
function runs(n, on, near) {
  const out = []
  for (let i = 0; i < n; i++) if (on(i)) { const last = out.at(-1); if (last && i - last[1] <= near) last[1] = i + 1; else out.push([i, i + 1]) }
  return out
}
const middle = list => list.toSorted((a, b) => a - b)[list.length >> 1]
/** The books' text is so wide: a line that ends well before didn't end for want of room. */
const PAGE = 1150
/** The height of a line of the books' text, in pixels, where the picture has no line to measure. */
const USUAL = 26

/** The lines of a picture: where each is, its words, where its letters stand, and whether it is plain text. `dark(x, y)` says where there is anything at all: the lines of a grid can be very pale. */
function linesOf({ width, height, dark, strong }) {
  const count = on => Array.from({ length: height }, (_, y) => { let n = 0; for (let x = 0; x < width; x++) if (on(x, y)) n++; return n }), any = count(dark), inked = count(strong)
  // Lines of text can be so close that only their pale edges touch. They are taken apart there, unless something runs through the gap: then it is one figure.
  const through = (a, b) => { if (b - a < 4) return false; for (let x = 0; x < width; x++) { let y = a; while (y < b && dark(x, y)) y++; if (y === b) return true } return false }
  const speck = ([a, b]) => b - a < 5 && any.slice(a, b).every(n => n < 300)
  const bands = runs(height, y => any[y] > 0, 0).flatMap(([top, end]) => {
    const parts = runs(end - top, y => inked[top + y] > 0, 0), out = []; let from = top
    // Where a tail touches the line below there is no gap, but hardly any ink. An upright line would run on.
    const upright = y => { for (let x = 0; x < width; x++) { let k = y - 7; while (k <= y + 7 && strong(x, k)) k++; if (k > y + 7) return true } return false }
    for (let i = 0; i < parts.length; i++) { const [a, b] = parts[i]; if (b - a < USUAL * 1.75) continue; let thin = -1; for (let y = a + 16; y < b - 16; y++) if (inked[top + y] <= 9 && (thin < 0 || inked[top + y] < inked[top + thin])) thin = y; if (thin > 0 && !upright(top + thin)) parts.splice(i--, 1, [a, thin], [thin, b]) }
    parts.forEach(([, b], i) => { const next = parts[i + 1]; if (next && !through(top + b, top + next[0])) { const cut = top + ((b + next[0]) >> 1); out.push([from, cut]); from = cut } })
    return [...out, [from, end]]
  }).reduce((all, b) => { const last = all.at(-1); if (last && (speck(b) || speck(last)) && b[0] - last[1] <= 6) last[1] = b[1]; else all.push([...b]); return all }, []) // the dot of an i, the dash under a word
  const usual = middle(bands.map(([a, b]) => b - a).filter(h => h >= 16 && h <= 40)) ?? USUAL
  const lines = bands.map(([top, end]) => {
    const words = runs(width, x => { for (let y = top; y < end; y++) if (dark(x, y)) return true; return false }, Math.round(usual * 0.19)), left = words[0][0], right = words.at(-1)[1]
    // Letters stand on the row under which there is suddenly much less ink.
    let base = end, most = 0; for (let y = top + ((end - top) >> 1); y < end; y++) { const less = inked[y] - (inked[y + 1] ?? 0); if (less > most) { most = less; base = y + 1 } }
    const apart = words.some((w, i) => i && w[0] - words[i - 1][1] > usual * 3), rule = right - left > usual * 12 && end - top < 6
    return { top, end, words, left, right, base, usual, rule, plain: end - top <= usual * 1.75 && !apart && !rule }
  })
  // What stands right above or below a drawn line is a row of a table.
  for (const [i, l] of lines.entries()) if (l.rule) for (const b of [lines[i - 1], lines[i + 1]]) if (b && Math.min(Math.abs(b.top - l.end), Math.abs(l.top - b.end)) < usual * 0.8) b.plain = false
  // So does what stands close to a figure and doesn't begin where text begins: its headings.
  const margin = Math.min(...lines.map(l => l.left)), near = (a, b) => a && b && !b.plain && Math.max(a.top, b.top) - Math.min(a.end, b.end) < usual * 1.2
  for (const list of [lines.keys(), lines.keys().toArray().reverse()]) for (const i of list) if (lines[i].left > margin + usual * 3 && (near(lines[i], lines[i + 1]) || near(lines[i], lines[i - 1]))) lines[i].plain = false
  return lines
}

/** Up to where a piece has something in it. A box around a few lines of code is as wide as the page, and its empty part only makes the code small. */
function filled({ dark, strong }, from, to, top, end) {
  // The box itself doesn't count: its right side, and the lines above and below that run all the way.
  let side = to; for (let x = to - 1; x > to - 8; x--) { let n = 0; for (let y = top; y < end; y++) if (strong(x, y)) n++; if (n > (end - top) * 0.8) side = x - 1 }
  let last = from; for (let y = top; y < end; y++) { let n = 0; for (let x = from; x < side; x++) if (strong(x, y)) n++; if (n < (side - from) * 0.85) for (let x = side - 1; x > last; x--) if (strong(x, y)) { last = x; break } }
  const cut = last + 14; if (cut - from > (to - from) * 0.85) return to
  // An upright line in the empty part means that it is a table, whose last columns are empty.
  const marks = x => { let n = 0; for (let y = top; y < end; y++) if (dark(x, y)) n++; return n }
  for (let x = last + 4, before = marks(last + 2); x < to - 6; x++) { const now = marks(x); if (now > before + (end - top) * 0.25) return to; before = now }
  return cut
}

/**
 * How to set a picture in a room so wide, both in its own pixels: the size it comes to, and its pieces as [x, y, width, height, to x, to y, scale].
 * `strong` says where the ink is that somebody reads. Null if the picture fits as it is.
 */
export function wrap(picture, room) {
  if (picture.width <= room) return null
  const lines = linesOf(picture); if (!lines.length) return null
  const left = Math.min(...lines.map(l => l.left)), right = Math.max(PAGE, ...lines.map(l => l.right)), { usual } = lines[0], pieces = []; let y = 0, wide = 0
  const gapAfter = i => (lines[i + 1] ? Math.min(lines[i + 1].top - lines[i].end, usual * 1.5) : 0)
  /** The next line belongs to the same paragraph if its first word would not have found room any more. */
  const goesOn = (a, b) => b?.plain && b.top - a.end < usual * 1.1 && b.left >= a.left - 4 && b.left - a.left < usual * 4 && a.right + usual * 0.3 + (b.words[0][1] - b.words[0][0]) > right - 2

  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].plain) { // with all that follows and isn't text either: the rows of a table keep their columns
      let k = i; while (lines[k + 1] && !lines[k + 1].plain) k++
      const part = lines.slice(i, k + 1), a = Math.min(...part.map(l => l.left)), top = part[0].top, b = filled(picture, a, Math.max(...part.map(l => l.right)), top, part.at(-1).end), h = part.at(-1).end - top, scale = Math.min(1, room / (b - a)), x = Math.min(a - left, room - (b - a) * scale)
      pieces.push([a, top, b - a, h, x, y, scale]); wide = Math.max(wide, x + (b - a) * scale); y += h * scale + gapAfter(k); i = k; continue
    }
    const first = lines[i], words = first.words.map((w, n) => ({ line: first, w, gap: n ? w[0] - first.words[n - 1][1] : 0 })), start = Math.min(first.left - left, room * 0.2); let last = first
    // The number or the dot of a list stands by itself, and the text beside it.
    const listed = words.length > 1 && first.left - left > 2 && words[0].w[1] - words[0].w[0] < usual * 1.6 && words[1].gap > usual * 0.25; let hang = listed ? words[1].w[0] - left : start
    while (goesOn(last, lines[i + 1])) { last = lines[++i]; if (!listed) hang = Math.min(last.left - left, room * 0.2); last.words.forEach((w, n) => words.push({ line: last, w, gap: n ? w[0] - last.words[n - 1][1] : usual * 0.3 })) }
    let row = [], x = start
    const put = () => { // the words of a row stand on one line, wherever they come from
      const up = Math.max(...row.map(r => (r.line.base - r.line.top) * r.scale)), down = Math.max(...row.map(r => (r.line.end - r.line.base) * r.scale))
      for (const r of row) pieces.push([r.w[0], r.line.top, r.w[1] - r.w[0], r.line.end - r.line.top, r.x, y + up - (r.line.base - r.line.top) * r.scale, r.scale])
      wide = Math.max(wide, row.at(-1).x + (row.at(-1).w[1] - row.at(-1).w[0]) * row.at(-1).scale); y += up + down; row = []
    }
    for (const word of words) {
      const w = word.w[1] - word.w[0]
      if (row.length && x + word.gap + w > room) { put(); y += usual * 0.4; x = hang } else if (row.length) x += word.gap
      const scale = Math.min(1, (room - x) / w); row.push({ ...word, x, scale }); x += w * scale
    }
    put(); y += gapAfter(i)
  }
  return { width: Math.ceil(wide), height: Math.ceil(y), pieces }
}
