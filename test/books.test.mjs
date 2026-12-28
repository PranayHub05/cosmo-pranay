import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createPractice } from '../server/practice.mjs'
import { createBooks } from '../server/books.mjs'

const root = mkdtempSync(join(tmpdir(), 'cosmo books ')), closing = []
after(() => { closing.forEach(f => f()); rmSync(root, { recursive: true, force: true }) })
const quiet = async work => { const { error } = console, said = []; console.error = (...a) => said.push(a.join(' ')); try { await work() } finally { console.error = error } return said }

/** Three books that hold nothing but their number, served as `how` says, and a "reader" that makes a bank with a question for each. */
let n = 0
const texts = ['one', 'two!', 'three'].map(t => t.repeat(1000)), sum = t => createHash('sha256').update(t).digest('hex'), books = texts.map((t, i) => ({ name: `${i + 1}.pdf`, size: t.length, sha256: sum(t) }))
function bankFile(file, size) {
  const db = new DatabaseSync(file)
  db.exec(`create table questions(id integer primary key, topic text, exam text, year integer, paper text, number text, type text, answer text, level integer, marks integer, options text, section text, words text, solution text); create table pictures(question integer, part text, width integer, height integer, png blob, primary key (question, part)) without rowid`)
  for (let i = 1; i <= size; i++) db.prepare("insert into questions values (?, 'Deadlock', 'GATE CSE', 2020, '', ?, 'one', 'A', 1, 1, 'ABCD', '', '', '')").run(i, String(i))
  db.close()
}
async function open(how = {}, over = {}) {
  const dir = join(root, String(++n)), file = join(dir, 'questions.db'), asked = [], made = [], saw = []
  mkdirSync(dir)
  const site = createServer((req, res) => {
    const i = Number(req.url.slice(1, 2)) - 1, as = how[i + 1]; asked.push(i + 1)
    if (as === 'gone') { res.writeHead(404); return res.end('Not Found') }
    if (as === 'cut') { res.writeHead(200, { 'content-length': texts[i].length }); res.write(texts[i].slice(0, 500)); return setTimeout(() => res.destroy(), 20) }
    if (as === 'silent') { res.writeHead(200, { 'content-length': texts[i].length }); return res.write(texts[i].slice(0, 500)) }
    if (as === 'moved') { res.writeHead(302, { location: `/${i + 1}-elsewhere.pdf` }); how[i + 1] = null; return res.end() }
    res.writeHead(200, { 'content-length': texts[i].length }); res.end(as === 'other' ? texts[i].toUpperCase() : texts[i])
  }).listen(0, '127.0.0.1')
  await new Promise(done => site.once('listening', done)); closing.push(() => { site.closeAllConnections(); site.close() })
  const store = createStore(openDb(':memory:')), practice = createPractice({ store, bank: null }); closing.push(() => practice.use(null))
  const make = async (files, out, far) => { made.push(files.map(f => readFileSync(f, 'utf8').slice(0, 5))); far({ done: 9, questions: 2 }); saw.push(it.state()); bankFile(out, over.finds ?? files.length); return over.finds ?? files.length }
  const it = createBooks({ file, folder: join(dir, 'books'), practice, books, from: `http://127.0.0.1:${site.address().port}/`, enough: 3, make, ...over })
  return { dir, file, asked, made, saw, practice, how, it, size: () => practice.overview().size }
}
const step = ({ it }) => (({ step, error }) => [step, error])(it.state())

test('a book of the right size with something else in it is not taken', async () => {
  const t = await open({ 2: 'other' }); await quiet(async () => { t.it.get(); await t.it.settled() }); assert.deepEqual([step(t)[0], /arrived damaged/.test(step(t)[1]), t.made.length], ['failed', true, 0])
})

test('one click: the books are fetched, read, and gone again', async () => {
  const t = await open({ 2: 'moved' })
  assert.deepEqual([step(t), t.size()], [[null, undefined], 0])
  t.it.get(); assert.throws(() => t.it.get(), /at it already/)
  await t.it.settled()
  assert.deepEqual([step(t), t.size(), t.made, readdirSync(t.dir)], [[null, undefined], 3, [['oneon', 'two!t', 'three']], ['questions.db']])
  assert.deepEqual([t.saw[0].step, t.saw[0].done, t.saw[0].questions], ['reading', 9, 2])
  t.it.get(); await t.it.settled()
  assert.equal(t.size(), 3, 'and again, over the bank that is open')
})

test('what went wrong is said, and a second try goes on from there', async () => {
  for (const [how, why] of [['cut', /broke off/], ['silent', /broke off/], ['gone', /isn’t there any more \(404\)/]]) {
    const t = await open({ 2: how }, how === 'silent' ? { silence: 1000 } : {}); t.it.get(); await t.it.settled()
    assert.equal(step(t)[0], 'failed'); assert.match(step(t)[1], why); assert.deepEqual([t.size(), t.made], [0, []])
    t.how[2] = null; t.it.get(); await t.it.settled()
    assert.deepEqual([step(t)[0], t.size(), t.asked], [null, 3, [1, 2, 2, 3]], 'the first book was here already')
  }
  const offline = await open({}, { fetch: async () => { throw new TypeError('fetch failed') } }); offline.it.get(); await offline.it.settled()
  assert.match(step(offline)[1], /can’t be reached/)
})

test('an edition that is printed differently leaves the questions there are alone', async () => {
  const t = await open(); t.it.get(); await t.it.settled()
  const less = createBooks({ file: t.file, folder: join(t.dir, 'books'), practice: t.practice, enough: 3, make: async (_, out) => { bankFile(out, 2); return 2 } })
  writeFileSync(join(t.dir, 'new.pdf'), 'x'); less.use([join(t.dir, 'new.pdf')]); await less.settled()
  assert.match(less.state().error, /only 2 questions in this file/); assert.equal(t.size(), 3)
  const broken = createBooks({ file: t.file, folder: join(t.dir, 'books'), practice: t.practice, make: async () => { throw new Error('no such font') } }); broken.use([join(t.dir, 'new.pdf')])
  assert.match((await quiet(() => broken.settled()))[0], /could not be read/)
  assert.match(broken.state().error, /can’t read this file/); assert.equal(t.size(), 3)
  assert.deepEqual(readdirSync(t.dir).sort(), ['new.pdf', 'questions.db'], 'nothing half made is left')
})

test('your own files are read where they are, and stay', async () => {
  const t = await open(), mine = ['a.pdf', 'b.pdf', 'c.pdf'].map(f => join(t.dir, f)); mine.forEach((f, i) => writeFileSync(f, texts[i]))
  assert.throws(() => t.it.use([]), /Choose the books/); assert.throws(() => t.it.use([join(t.dir, 'd.pdf')]), /Choose the books/)
  t.it.use(mine); await t.it.settled()
  assert.deepEqual([t.size(), mine.every(f => existsSync(f)), t.asked], [3, true, []])
})
