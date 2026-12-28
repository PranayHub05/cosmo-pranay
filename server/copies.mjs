// The copies of your data: one a day, the last two weeks of them, in a folder you can choose. Any of them can become the data again.
import { rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS, backup, copiesIn, copyTo, openDb } from './db.mjs'
import { createStore } from './store.mjs'
import { UserError, need } from './errors.mjs'

/** `folder` is where they go until you choose another. When that one can't be written to they go to `beside`: a stick that isn't plugged in is no reason to have none. */
export function createCopies({ db, store, file, folder, beside }) {
  let failed = false
  const chosen = () => store.read('copies') ?? folder, into = dir => backup(db, dir, store.today())
  const newest = dir => { try { return copiesIn(dir).at(-1)?.slice(6, -3) ?? null } catch { return null } }

  return {
    file, folder: chosen,
    /** Today's copy, if there is none yet. */
    keep() {
      try { into(chosen()); failed = false } catch (e) {
        failed = true; console.warn(`Could not write to ${chosen()}: ${e.message}`)
        try { into(beside) } catch (e) { console.error(`Could not make the daily copy: ${e.message}`) }
      }
    },
    /** From now on they go here. Those there are stay where they are. */
    moveTo(dir) {
      need(typeof dir === 'string' && isAbsolute(dir), 'That is not a folder.')
      try { into(dir) } catch { throw new UserError(`Cosmo can’t write to ${dir}. Choose another folder.`) }
      store.write('copies', dir); failed = false
    },
    /** The data as it is, before something else takes its place. Without it nothing is replaced. */
    before() {
      const name = `before-import-${new Date(store.now()).toISOString().replace(/[:.]/g, '-')}.db`
      for (const dir of [chosen(), beside]) try { return copyTo(db, join(dir, name)) } catch (e) { console.warn(`Could not write to ${dir}: ${e.message}`) }
      throw new UserError('Cosmo couldn’t keep a copy of what is there now, so nothing was replaced.', 500)
    },
    state: () => ({ file, folder: chosen(), last: newest(failed ? beside : chosen()), instead: failed ? beside : null }),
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
