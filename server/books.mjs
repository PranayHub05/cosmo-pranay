// Where the question bank comes from. Cosmo doesn't bring the questions along: they are GATE Overflow's. It gets the three books from
// GATE Overflow's own free download, or takes those you have, and cuts the questions out here on your computer.
import { createHash } from 'node:crypto'
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { DatabaseSync } from 'node:sqlite'
import { Transform } from 'node:stream'
import { Worker } from 'node:worker_threads'
import { UserError, need } from './errors.mjs'
import { openBank } from './practice.mjs'

export const PAGE = 'https://github.com/GATEOverflow/GO-PDFs/releases/tag/gatecse-2027'
const FROM = 'https://github.com/GATEOverflow/GO-PDFs/releases/download/gatecse-2027/'
/** The edition for GATE 2027, as it was in December 2026. */
export const BOOKS = [
  { name: 'filter1_volume1.pdf', size: 13_845_135, sha256: 'e42a70646bdbc4f86edff44b97555a94c866deda508c761da40c20d95b493a2d' },
  { name: 'filter1_volume2.pdf', size: 14_910_671, sha256: '457f9e583b943b3c41e78d8431b09e322123b0d80765396af36ee2100196714f' },
  { name: 'filter1_volume3.pdf', size: 17_020_360, sha256: '5c552941136eb96612fabec8a5b2cb67fc07c17023ce15628408ca27d6640c24' },
]
/** Their pages and the questions printed on them: each is a step on the way. With far fewer questions it can't be all three, or is an edition that is laid out differently. */
const PAGES = 1247, PRINTED = 3822, ENOUGH = 3000
/** Without a byte for this long the download is given up. */
const SILENCE = 30_000

/** The bank made from these books, in a thread of its own. */
const inThread = (files, out, far) => new Promise((done, fail) => {
  let size = 0
  new Worker(new URL('pyq/maker.mjs', import.meta.url), { workerData: { files, out } }).on('message', m => { if (m.done) far(m); else size = m.size }).on('error', fail).on('exit', () => done(size))
})

async function sumOf(file) { const h = createHash('sha256'); for await (const part of createReadStream(file)) h.update(part); return h.digest('hex') }

/** `file` is where the bank goes, `folder` where the books are kept while they are needed. */
export function createBooks({ file, folder, practice, books = BOOKS, from = FROM, enough = ENOUGH, silence = SILENCE, make = inThread, fetch = globalThis.fetch }) {
  let now = { step: null }, work = null
  const total = books.reduce((n, b) => n + b.size, 0)

  /** One book, unless an earlier try got it already. */
  async function get({ name, size: known, sha256 }, came) {
    const path = join(folder, name), unfinished = `${path}.part`
    if (existsSync(path) && await sumOf(path) === sha256) return path
    const quiet = new AbortController(); let timer
    const heard = () => { clearTimeout(timer); timer = setTimeout(() => quiet.abort(), silence) }
    try {
      heard()
      const r = await fetch(from + name, { signal: quiet.signal }).catch(() => { throw new UserError('GATE Overflow’s download can’t be reached. Check your internet connection.') })
      need(r.ok && r.body, `GATE Overflow’s download isn’t there any more (${r.status}). If you have the books, choose the files yourself.`)
      let n = 0; const size = Number(r.headers.get('content-length')) || null
      const count = new Transform({ transform(part, _, on) { heard(); n += part.length; came(n); on(null, part) } })
      await pipeline(r.body, count, createWriteStream(unfinished), { signal: quiet.signal }).catch(e => { throw e.code === 'ENOSPC' ? new UserError('There is no room left on the disk.') : new UserError('The download broke off. Try again: what is here already stays.') })
      need(size == null || n === size, 'The download broke off. Try again: what is here already stays.')
      // Another size is another edition, and may be read all the same. The right size with something else in it is not what was sent.
      need(n !== known || await sumOf(unfinished) === sha256, 'A book arrived damaged. Try again: what is here already stays.')
      renameSync(unfinished, path)
      return path
    } finally { clearTimeout(timer) }
  }

  /** The questions of another Cosmo of yours, ready made. How many there are, or 0 if this is no such file. */
  function readyMade(path) {
    let db; try { db = new DatabaseSync(path, { readOnly: true }); db.prepare('select png from pictures limit 1').get(); return db.prepare('select count(*) n from questions').get().n } catch { return 0 } finally { db?.close() }
  }

  /** Reads the books, and puts what is in them in the place of the bank there was. */
  async function read(files) {
    const fresh = `${file}.new`
    try {
      if (files.length === 1 && readyMade(files[0]) >= enough) { copyFileSync(files[0], fresh); practice.use(null); try { renameSync(fresh, file) } finally { practice.use(openBank(file)) } return }
      now = { step: 'reading', done: 0, of: PAGES + PRINTED, questions: 0 }
      const size = await make(files, fresh, far => { now = { ...now, ...far } }).catch(e => { console.error('The books could not be read:', e); throw new UserError(`Cosmo can’t read ${files.length === 1 ? 'this file' : 'these files'}. It needs the three volumes GATE Overflow made for GATE CSE 2027, as PDF.`) })
      need(size >= enough, `Cosmo found ${size ? `only ${size.toLocaleString('en')}` : 'no'} questions in ${files.length === 1 ? 'this file' : 'these files'}. It knows the three volumes GATE Overflow made for GATE CSE 2027, and needs all of them.`)
      practice.use(null) // Windows doesn't replace a file that is open
      try { renameSync(fresh, file) } finally { practice.use(openBank(file)) }
    } finally { rmSync(fresh, { force: true }) }
  }

  function begin(task) {
    need(!work, 'Cosmo is at it already.', 409)
    work = task().then(() => { now = { step: null } }, e => {
      if (!(e instanceof UserError)) console.error('The questions could not be made:', e)
      now = { step: 'failed', error: e instanceof UserError ? e.message : 'Something went wrong with the books. Cosmo’s log says more.' }
    }).finally(() => { work = null })
  }

  return {
    state: () => ({ ...now, size: total, page: PAGE }),
    /** Gets the books, and lets go of them once the questions are out. */
    get: () => begin(async () => {
      mkdirSync(folder, { recursive: true })
      const files = []; let before = 0
      for (const b of books) { now = { step: 'getting', done: before, of: total }; files.push(await get(b, n => { now = { ...now, done: before + n } })); before += b.size }
      await read(files); rmSync(folder, { recursive: true, force: true })
    }),
    /** The same with books that are here already. They are only read. */
    use(files) { need(Array.isArray(files) && files.length && files.every(f => existsSync(f)), 'Choose the books first.'); begin(() => read(files)) },
    settled: () => work ?? Promise.resolve(),
  }
}
