import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MIGRATIONS, openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createCopies, readCopy } from '../server/copies.mjs'
import { start } from '../server/main.mjs'
import about from '../package.json' with { type: 'json' }

/** Folders on people's computers have such names. */
const root = mkdtempSync(join(tmpdir(), 'cosmo test Zoë देव ')), at = (d, h = 10) => new Date(2026, 11, d, h).getTime(), opened = []
after(async () => { for (const c of opened) await c.close(); rmSync(root, { recursive: true, force: true }) })
let n = 0
const place = () => join(root, String(++n))

function open(t = at(27)) {
  const dir = place(), file = join(dir, 'cosmo.db'), c = { t }, db = openDb(file), store = createStore(db, { clock: () => c.t }), folder = join(dir, 'Cosmo backups'), beside = join(dir, 'backups')
  opened.push({ close: () => db.close() })
  return { dir, c, store, folder, beside, copies: createCopies({ db, store, file, folder, beside }) }
}
const quiet = work => { const { warn } = console, said = []; console.warn = (...a) => said.push(a.join(' ')); try { work() } finally { console.warn = warn } return said }

test('one copy a day, the last two weeks of them, and nothing else in the folder is touched', () => {
  const { c, copies, folder } = open()
  mkdirSync(folder); writeFileSync(join(folder, 'cosmo-notes.db'), 'mine'); writeFileSync(join(folder, 'cosmo-2026-12-20.db.part'), 'cut short')
  assert.deepEqual(copies.state(), { file: copies.file, folder, last: null, instead: null })
  for (let d = 27; d < 27 + 20; d++) { c.t = at(d); copies.keep(); copies.keep() }
  const there = readdirSync(folder)
  assert.deepEqual([there.length, there[0], there.at(-2), there.at(-1)], [15, 'cosmo-2027-01-02.db', 'cosmo-2027-01-15.db', 'cosmo-notes.db'], 'fourteen, and the file that is not ours')
  assert.equal(copies.state().last, '2027-01-15')
  assert.equal(new DatabaseSync(join(folder, there[0]), { readOnly: true }).prepare('select count(*) n from topics').get().n, 119)
})

test('a folder that is gone is no reason to have no copy, and one you choose must take one', () => {
  const { c, dir, copies, folder, beside } = open()
  writeFileSync(join(dir, 'a file'), ''); const never = join(dir, 'a file', 'in it')
  assert.throws(() => copies.moveTo(never), /can’t write to/); assert.throws(() => copies.moveTo('backups'), /not a folder/); assert.throws(() => copies.moveTo(null), /not a folder/)
  assert.equal(copies.folder(), folder, 'the old one stays')
  const stick = join(dir, 'stick'); copies.moveTo(stick)
  assert.deepEqual([copies.folder(), copies.state().last, readdirSync(stick)], [stick, '2026-12-27', ['cosmo-2026-12-27.db']])
  rmSync(stick, { recursive: true }); writeFileSync(stick, 'now a file: like a stick that is not plugged in'); c.t = at(28)
  assert.match(quiet(copies.keep)[0], /Could not write to/)
  assert.deepEqual([copies.state().last, copies.state().instead, readdirSync(beside)], ['2026-12-28', beside, ['cosmo-2026-12-28.db']])
  quiet(() => copies.before()); assert.equal(readdirSync(beside).length, 2)
  rmSync(stick); c.t = at(29); copies.keep()
  assert.deepEqual([copies.state().instead, readdirSync(stick)], [null, ['cosmo-2026-12-29.db']], 'it is back')
})

const aside = () => readdirSync(tmpdir()).filter(f => /^cosmo-[0-9a-f-]{36}\.db/.test(f)).length
test('only a copy of the data is taken for one, and nothing is left behind of the look at it', () => {
  const { store, dir, folder, copies } = open(), before = aside(), foreign = join(dir, 'foreign.db'), other = new DatabaseSync(foreign)
  other.exec('create table questions(id integer primary key); create table settings(key text)'); other.close()
  for (const bytes of [Buffer.from(''), Buffer.from('hello'), readFileSync(foreign), Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(5000, 7)])]) assert.throws(() => readCopy(bytes), /not a copy of Cosmo’s data/)
  store.saveSession({ started_at: at(27, 8), focus_s: 3600 }); copies.keep()
  const whole = readFileSync(join(folder, 'cosmo-2026-12-27.db'))
  assert.deepEqual(readCopy(whole).sessions.map(s => s.focus_s), [3600])
  assert.throws(() => readCopy(whole.subarray(0, whole.length / 2)), /damaged/)
  const newer = join(dir, 'newer.db'); writeFileSync(newer, whole); const db = new DatabaseSync(newer); db.exec(`pragma user_version = ${MIGRATIONS.length + 1}`); db.close()
  assert.throws(() => readCopy(readFileSync(newer)), /newer Cosmo/)
  assert.equal(aside(), before)
})

test('a copy from the first version of Cosmo still goes in', () => {
  const dir = place(), file = join(dir, 'old.db'); mkdirSync(dir)
  const old = new DatabaseSync(file)
  old.exec(MIGRATIONS[0]); old.exec(`pragma user_version = 1;
    insert into subjects(id, name, created_at) values (1, 'OS', 0); insert into topics(id, subject_id, name, created_at) values (1, 1, 'Deadlock', 0);
    insert into reviews(id, topic_id, at, day, rating, seconds) values (1, 1, ${at(25)}, '2026-12-25', 4, 300)`); old.close()
  const data = readCopy(readFileSync(file)), { store } = open()
  store.importAll(data)
  assert.deepEqual([data.version, store.topics().map(t => [t.title, t.lastRating])], [MIGRATIONS.length, [['Deadlock', 4]]])
})

let port = 47_470
/** The program as the app starts it, with what the app would do written down. */
async function run(dir, over = {}) {
  const asked = [], desk = { open: p => { asked.push(['open', p]) }, choose: async from => { asked.push(['choose', from]); return over.chosen ?? null }, pick: async () => null, updates() {}, restart() {}, link: l => { asked.push(['link', l]) }, theme: () => {}, front: () => { asked.push(['front']) } }
  const cosmo = await start({ data: join(dir, 'data'), bank: join(dir, 'data', 'questions.db'), copies: join(dir, 'Cosmo backups'), port: port += 20, desk }); opened.push(cosmo)
  const send = async (method, path, body = {}, type = 'application/json') => { const r = await fetch(`${cosmo.url}api${path}`, { method, ...(method === 'POST' && { headers: { 'content-type': type }, body: type === 'application/json' ? JSON.stringify(body) : body }) }); return { status: r.status, body: await r.json() } }
  return { cosmo, asked, send, close: async () => { opened.splice(opened.indexOf(cosmo), 1); await cosmo.close() } }
}

test('the program: where everything is, and back to how it was on another day', async () => {
  const dir = place(), one = await run(dir), today = (await one.send('GET', '/today')).body.today, folder = join(dir, 'Cosmo backups'), copy = join(folder, `cosmo-${today}.db`)
  assert.deepEqual((await one.send('GET', '/data')).body, { version: about.version, app: true, file: join(dir, 'data', 'cosmo.db'), folder, last: today, instead: null })
  await one.send('POST', '/data/open', { what: 'copies' }); await one.send('POST', '/data/open', {}); await one.send('POST', '/data/copies'); await one.send('POST', '/open', { link: 'file:///C:/notes.pdf' }); await one.send('POST', '/front')
  assert.deepEqual(one.asked, [['open', folder], ['open', join(dir, 'data', 'cosmo.db')], ['choose', folder], ['link', 'file:///C:/notes.pdf'], ['front']])
  await one.send('POST', '/sessions', { started_at: Date.now() - 7_200_000, focus_s: 3600 })
  assert.equal((await one.send('GET', '/today')).body.done, 3600)
  assert.deepEqual(await one.send('POST', '/import', Buffer.from('nonsense'), 'application/vnd.sqlite3'), { status: 400, body: { error: 'That is not a copy of Cosmo’s data, or it is damaged.' } })
  assert.equal(readdirSync(folder).length, 1, 'no copy is made for nothing')
  assert.equal((await one.send('POST', '/import', readFileSync(copy), 'application/vnd.sqlite3')).status, 200)
  assert.equal((await one.send('GET', '/today')).body.done, 0, 'as it was when that copy was made')
  const kept = readdirSync(folder).find(f => f.startsWith('before-import-'))
  assert.equal((await one.send('POST', '/import', readFileSync(join(folder, kept)), 'application/vnd.sqlite3')).status, 200)
  assert.equal((await one.send('GET', '/today')).body.done, 3600, 'and forward again')
  assert.equal((await one.send('POST', '/sessions', Buffer.from('x'), 'application/vnd.sqlite3')).status, 415, 'files are for importing only')
  await one.close()
})

test('closed and started again, the clock and the choice of a folder are still there', async () => {
  const dir = place(), elsewhere = join(dir, 'OneDrive'), one = await run(dir, { chosen: elsewhere })
  const { body: { state } } = await one.send('POST', '/timer', { action: 'start', kind: 'study' })
  assert.equal((await one.send('POST', '/data/copies')).body.folder, elsewhere)
  await one.close()
  assert.deepEqual(readdirSync(join(dir, 'data')), ['cosmo.db'], 'one whole file, nothing beside it')
  const two = await run(dir)
  assert.deepEqual([(await two.send('GET', '/timer')).body.state.id, (await two.send('GET', '/data')).body.folder, existsSync(elsewhere)], [state.id, elsewhere, true])
  await two.close()
})

test('another program on its port only means the next one', async () => {
  const at = port += 20, taken = createServer().listen(at, '127.0.0.1'); await new Promise(done => taken.once('listening', done))
  const dir = place(), cosmo = await start({ data: join(dir, 'data'), bank: join(dir, 'none.db'), port: at }); opened.push(cosmo)
  assert.equal(cosmo.port, at + 1); assert.equal((await (await fetch(`${cosmo.url}api/ping`)).json()).app, 'cosmo'); taken.close()
})

test('without the app nothing is opened for you, and a demo has no files', async () => {
  const dir = place(), cosmo = await start({ data: join(dir, 'data'), bank: join(dir, 'none.db'), port: port += 20 }), send = (method, path, body) => fetch(`${cosmo.url}api${path}`, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); opened.push(cosmo)
  assert.deepEqual([(await (await send('GET', '/data')).json()).app, (await send('POST', '/data/open', { what: 'data' })).status, (await send('POST', '/practice/books', { own: true })).status], [false, 409, 409])
})

test('while a block or a test runs it isn’t the time to install a newer version', async () => {
  const dir = place(), { cosmo, send, close } = await run(dir); assert.equal(cosmo.busy, false)
  await send('POST', '/timer', { action: 'start', kind: 'solve' }); assert.equal(cosmo.busy, true); await send('POST', '/timer', { action: 'pause' }); assert.equal(cosmo.busy, true, 'a pause is no end'); await send('POST', '/timer', { action: 'discard' }); assert.equal(cosmo.busy, false)
  const db = new DatabaseSync(join(dir, 'data', 'cosmo.db')), put = at => db.prepare("insert into tests(at, day, limit_s, subjects) values (?, '2026-12-28', 600, '[1]')").run(at)
  put(Date.now() - 300_000); assert.equal(cosmo.busy, true); db.exec('delete from tests'); put(Date.now() - 900_000); assert.equal(cosmo.busy, false, 'its time ran out while nobody looked'); db.close(); await close()
})
