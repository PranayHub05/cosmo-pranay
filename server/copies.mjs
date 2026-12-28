// The copies of your data: one a day, the last two weeks of them, in a folder you can choose. Any of them can become the data again.
import { copyFileSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS, backup, copiesIn, copyTo, entriesOf, openDb } from './db.mjs'
import { createStore } from './store.mjs'
import { UserError, need } from './errors.mjs'

/** The copies made before an import that are kept, the latest ones. */
const IMPORT_COPIES_KEPT = 5

/** The folder you chose for the copies, written down beside the data file too: when that is gone, it still says where they are. */
const noteOf = file => join(dirname(file), 'copies-folder.txt')
const chosenFor = file => { try { return readFileSync(noteOf(file), 'utf8').trim() || null } catch { return null } }

/** The newest copy that holds anything, when the data file is gone or empty. `folders` are where Cosmo puts them by itself. Null if all is well, or if there is nothing to go back to. */
export function lostData(file, folders) {
  try { if (statSync(file).size > 0) return null } catch (e) { if (e.code !== 'ENOENT') throw e }
  const all = [...new Set([chosenFor(file), ...folders].filter(Boolean))].flatMap(dir => {
    try { return readdirSync(dir).flatMap(name => { const [, kind, day] = /^(cosmo|before-update)-(\d{4}-\d{2}-\d{2}).*\.db$/.exec(name) ?? []; return day ? [{ path: join(dir, name), day, daily: kind === 'cosmo' }] : [] }) } catch { return [] }
  })
  return all.sort((a, b) => b.daily - a.daily || (a.day < b.day ? 1 : -1)).find(c => entriesOf(c.path) > 0) ?? null
}

/** Makes this copy the data file; null for a new, empty one. What is left of the old file is kept under another name: it belongs to no other. */
export function beginWith(copy, file, now = Date.now()) {
  if (copy) copyFileSync(copy, `${file}.part`)
  for (const end of ['-wal', '-shm']) if (existsSync(file + end)) renameSync(file + end, `${file}.lost-${now}${end}`)
  if (copy) renameSync(`${file}.part`, file)
}

/** `folder` is where they go until you choose another. When that one can't be written to they go to `beside`: a stick that isn't plugged in is no reason to have none. */
export function createCopies({ db, store, file, folder, beside }) {
  let failed = false, nowhere = false
  const note = () => { try { store.read('copies') ? writeFileSync(noteOf(file), store.read('copies')) : rmSync(noteOf(file), { force: true }) } catch (e) { console.warn(`Could not write down where the copies are: ${e.message}`) } }
  const chosen = () => store.read('copies') ?? folder, into = dir => backup(db, dir, store.today())
  const newest = dir => { try { return copiesIn(dir).at(-1)?.slice(6, -3) ?? null } catch { return null } }

  note()
  return {
    file, folder: chosen,
    /** Today's copy, if there is none yet. */
    keep() {
      nowhere = false
      try { into(chosen()); failed = false } catch (e) {
        failed = true; console.warn(`Could not write to ${chosen()}: ${e.message}`)
        try { into(beside) } catch (e) { nowhere = true; console.error(`Could not make the daily copy: ${e.message}`) }
      }
    },
    /** From now on they go here. Those there are stay where they are. */
    moveTo(dir) {
      need(typeof dir === 'string' && isAbsolute(dir), 'That is not a folder.')
      try { into(dir) } catch { throw new UserError(`Cosmo can’t write to ${dir}. Choose another folder.`) }
      store.write('copies', dir); failed = nowhere = false; note()
    },
    /** The data as it is, before something else takes its place. Without it nothing is replaced. It says where that copy is. */
    before() {
      const name = `before-import-${new Date(store.now()).toISOString().replace(/[:.]/g, '-')}.db`
      for (const dir of [chosen(), beside]) try { copyTo(db, join(dir, name)); return join(dir, name) } catch (e) { console.warn(`Could not write to ${dir}: ${e.message}`) }
      throw new UserError('Cosmo couldn’t keep a copy of what is there now, so nothing was replaced.', 500)
    },
    /** Something else did take its place: of these copies the last few are enough. If it didn't, this one was for nothing. */
    after(copy, replaced) {
      if (!replaced) return rmSync(copy, { force: true })
      for (const f of readdirSync(dirname(copy)).filter(f => /^before-import-.+\.db$/.test(f)).sort().slice(0, -IMPORT_COPIES_KEPT)) rmSync(join(dirname(copy), f), { force: true })
    },
    state: () => ({ file, folder: chosen(), last: newest(failed && !nowhere ? beside : chosen()), instead: failed && !nowhere ? beside : null, ...(nowhere && { nowhere }) }),
  }
}

/** A copy of the data file, as Export would write it. It is opened aside and brought up to date first, so one from an older Cosmo will do. */
export function readCopy(bytes) {
  const aside = join(tmpdir(), `cosmo-${randomUUID()}.db`)
  try {
    writeFileSync(aside, bytes)
    const db = new DatabaseSync(aside)
    try {
      const version = db.prepare('pragma user_version').get().user_version, known = db.prepare("select count(*) n from sqlite_master where type = 'table' and name in ('settings', 'subjects', 'topics', 'goals', 'sessions')").get().n
      need(version > 0 && known === 5, 'That is not a copy of Cosmo’s data.') // another program's file would pass for a new, empty Cosmo
      need(version <= MIGRATIONS.length, 'That copy was made by a newer Cosmo. Update the app, then try again.')
    } finally { db.close() }
    const copy = openDb(aside)
    try { return createStore(copy).exportAll() } finally { copy.close() }
  } catch (e) {
    if (e instanceof UserError) throw e
    throw new UserError('That is not a copy of Cosmo’s data, or it is damaged.')
  } finally { for (const end of ['', '-wal', '-shm', '-journal']) rmSync(aside + end, { force: true }) }
}
