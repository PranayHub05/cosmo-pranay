// The lines of a question, wrapped anew for a phone. The pictures here are made of boxes, as words look from afar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wrap } from '../web/app/wrap.js'

/** `boxes` are [x, y, width, height], with a fifth value for pale ones. */
function picture(width, height, boxes) {
  const ink = new Uint8Array(width * height); for (const [x, y, w, h, pale] of boxes) for (let j = y; j < y + h; j++) ink.fill(pale ? 1 : 2, j * width + x, j * width + x + w)
  return { width, height, dark: (x, y) => ink[y * width + x] > 0, strong: (x, y) => ink[y * width + x] > 1 }
}
/** A line of words, each so wide, 10 apart. */
const line = (y, words, x = 0) => words.map(w => { const at = x; x += w + 10; return [at, y, w, 24] })
const rows = set => Object.values(Object.groupBy(set.pieces, p => Math.round(p[5]))).map(r => r.map(p => p[2]))

test('a paragraph is set in the room there is, word by word, in order and with nothing lost', () => {
  const words = Array(12).fill(90), p = picture(1200, 60, [...line(0, words), ...line(34, [100, 80])]); assert.equal(wrap(p, 1200), null, 'it fits')
  const set = wrap(p, 400); assert.deepEqual(rows(set), [[90, 90, 90, 90], [90, 90, 90, 90], [90, 90, 90, 90], [100, 80]]); assert.ok(set.width <= 400)
  assert.equal(set.pieces.length, 14); assert.deepEqual(set.pieces.map(q => q[1] * 2000 + q[0]), set.pieces.map(q => q[1] * 2000 + q[0]).toSorted((a, b) => a - b))
  // The first line is full here: the second goes on in the same row.
  assert.deepEqual(rows(wrap(picture(1200, 60, [...line(0, [...words.slice(1), 60, 30]), ...line(34, [100, 80])]), 700)), [Array(7).fill(90), [90, 90, 90, 90, 60, 30, 100, 80]])
})

test('a line that ended by itself isn’t joined with the next, and the text of a list stays beside its number', () => {
  const set = wrap(picture(1200, 100, [...line(0, [200, 200]), ...line(40, [20, 200, 200, 200], 30)]), 300)
  assert.deepEqual(rows(set), [[200], [200], [20, 200], [200], [200]]); assert.equal(set.pieces[4][4], set.pieces[3][4], 'under the text, not under the number')
})

test('a table and a figure stay in one piece, also when their lines are pale, and an empty part of a box is left out', () => {
  const grid = [0, 1, 2, 3].flatMap(i => [[300 + i * 200, 0, 2, 122, true], [300, i * 40, 602, 2, true]]), table = wrap(picture(1200, 200, [...grid, [330, 10, 60, 22], [530, 50, 60, 22], ...line(150, [100, 100])]), 400)
  assert.deepEqual([table.pieces[0].slice(0, 4), table.pieces[0][6] < 0.7, table.pieces.length], [[300, 0, 602, 122], true, 3])
  const box = [[0, 0, 1200, 2], [0, 120, 1200, 2], [0, 0, 2, 122], [1198, 0, 2, 122]], code = wrap(picture(1200, 122, [...box, [20, 10, 200, 22], [40, 40, 220, 22], [20, 80, 60, 22]]), 400)
  assert.deepEqual([code.pieces.length, code.pieces[0][6], code.pieces[0][2] < 300], [1, 1, true], 'as large as the text')
})
