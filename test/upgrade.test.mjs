// Somebody may skip one version or twenty. test/data has a made-up data file of every version that was released (tools/sample.mjs), and each has to come through whole.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MIGRATIONS, openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createForest } from '../server/forest/forest.mjs'
import { agenda } from '../server/today.mjs'
import { stats } from '../server/stats.mjs'
import about from '../package.json' with { type: 'json' }

const DATA = new URL('data/', import.meta.url), released = readdirSync(DATA).filter(f => f.endsWith('.sql')).map(f => f.slice(0, -4)), NOW = new Date(2026, 11, 14, 10).getTime()
const sql = version => readFileSync(new URL(`${version}.sql`, DATA), 'utf8')

/** Runs `work` with a data file of that version in a folder of its own. */
function withFile(version, work) {
  const dir = mkdtempSync(join(tmpdir(), 'cosmo-')), file = join(dir, 'cosmo.db'), db = new DatabaseSync(file)
  db.exec('pragma foreign_keys = off; pragma journal_mode = wal'); db.exec(sql(version)); db.close()
  try { return work({ dir, file, keep: join(dir, 'backups') }) } finally { rmSync(dir, { recursive: true, force: true }) }
}
// Files that are laid out the same have the same to lose: the newest of each kind will do.
const kinds = [...new Map(released.map(v => [Number(/user_version ?= ?(\d+)/i.exec(sql(v))[1]), v])).values()]
/** Everything in a file, table by table, and how new it is. */
function all(file) {
  const db = new DatabaseSync(file, { readOnly: true })
  try { return { version: db.prepare('pragma user_version').get().user_version, tables: Object.fromEntries(db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name").all().map(t => [t.name, db.prepare(`select * from ${t.name}`).all().map(r => ({ ...r }))])) } } finally { db.close() }
}
const before = dir => (existsSync(dir) ? readdirSync(dir).filter(f => f.startsWith('before-update-') || f === 'not-updated.db') : [])

test('this version has left its data file for all that come after it', () => {
  assert.ok(released.includes(about.version), `run: node tools/sample.mjs, for ${about.version}`)
})

for (const version of released) {
  test(`somebody who comes from ${version} finds everything`, () => withFile(version, ({ file, keep }) => {
    const old = all(file), db = openDb(file, { keep }), store = createStore(db, { clock: () => NOW }), sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0)
    try {
      const now = all(file).tables, was = old.tables
      assert.deepEqual([now.sessions.length, sum(now.sessions, 'focus_s'), now.session_topics.map(r => r.rating), now.attempts.map(a => [a.question, a.correct, a.seconds])], [was.sessions.length, sum(was.sessions, 'focus_s'), was.session_topics.map(r => r.rating), was.attempts.map(a => [a.question, a.correct, a.seconds])])
      assert.deepEqual([now.topics.map(t => t.name), now.goals.map(g => g.title), now.marks.length, now.todos.length, now.watched.length], [was.topics.map(t => t.name), was.goals.map(g => g.title), was.marks.length, was.todos.length, was.watched.length])
      assert.deepEqual([store.settings().targetMinutes, store.settings().examDay, store.settings().theme, store.read('forest').environment], [210, '2028-02-06', 'dark', 'aurora'], 'what was set stays set')
      assert.equal(store.topics().find(t => t.title === 'Deadlock').lastRating, 9)
      // Every screen has what it needs, and the clock that was running is still there.
      const forest = createForest(store, { now: () => null }); assert.ok(agenda(store).topics && stats(store, null, {}).hours && store.exportAll().sessions.length); assert.ok(forest.config()); assert.equal(createTimer(store).current().phase, 'focus')
    } finally { db.close() }
    const copies = before(keep); assert.equal(copies.length, old.version < MIGRATIONS.length ? 1 : 0, 'a copy, if anything had to be done')
    if (copies.length) assert.deepEqual(all(join(keep, copies[0])), old, 'the copy is the file as it was')
  }))

  test(`a file exported by ${version} can be brought in`, async () => {
    const { settings, ...tables } = withFile(version, ({ file }) => all(file).tables), of = key => JSON.parse(settings.find(s => s.key === key)?.value ?? '{}'), data = withFile(version, ({ file }) => all(file).version)
    const store = createStore(openDb(':memory:'), { clock: () => NOW }); await store.importAll({ app: 'cosmo', version: data, settings: { ...of('app'), gone_by_now: 1 }, forest: of('forest'), forestState: of('forestState'), ...tables })
    assert.deepEqual([store.exportAll().sessions.length, store.exportAll().attempts.length, store.settings().targetMinutes, store.read('forest').environment], [tables.sessions.length, tables.attempts.length, 210, 'aurora'])
  })

  if (!kinds.includes(version)) continue
  // Steps as later versions could bring them: a new table, a new column, one that is worked out from others, a table built anew.
  const LATER = ['create table later(id integer primary key, session_id integer references sessions(id)) strict; insert into later(session_id) select id from sessions', "alter table topics add column hue text not null default ''; update topics set hue = 'h' || id",
    "alter table marks rename to old_marks; create table marks(day text primary key, icon text not null, name text not null, kind text not null default 'day') strict; insert into marks(day, icon, name) select day, icon, name from old_marks; drop table old_marks", { sql: 'drop table later', changes: ['later'] }]
  test(`from ${version} many versions ahead is the same as one after the other`, () => {
    const steps = [...MIGRATIONS, ...LATER], jump = withFile(version, ({ file, keep }) => { openDb(file, { keep, steps }).close(); assert.equal(before(keep).length, 1); return all(file) })
    const walk = withFile(version, ({ file }) => { for (let upTo = all(file).version + 1; upTo <= steps.length; upTo++) openDb(file, { steps, upTo }).close(); return all(file) })
    assert.deepEqual(jump, walk); assert.equal(jump.version, steps.length)
  })

  test(`if a step after ${version} fails, or loses something, the file stays as it was`, () => {
    for (const [last, why] of [['this is not a step', /syntax error/], ['delete from sessions where id = 1', /leads nowhere/], ['delete from watched; delete from later; delete from session_topics where session_id = 1; delete from sessions where id = 1', /fewer sessions and seconds of study than/], ['delete from attempts', /fewer tries/], ['update session_topics set rating = null', /fewer ratings/], ['insert into later(session_id) values (999)', /leads nowhere/]]) withFile(version, ({ file, keep }) => {
      const old = all(file); assert.throws(() => openDb(file, { keep, steps: [...MIGRATIONS, LATER[0], LATER[1], last] }), e => why.test(e.message) && e.message.includes('as it was before') && e.message.includes(before(keep)[0]))
      assert.deepEqual(all(file), old, last); assert.deepEqual(all(join(keep, before(keep)[0])), old); openDb(file, { keep }).close() // and the Cosmo it belongs to still opens it
    })
  })
}

for (const version of kinds) test(`what a step after ${version} changes without saying so is undone`, () => {
  const wrong = { "update topics set notes = ''": /topics\.notes/, 'update session_topics set rating = 3 where rating > 3': /session_topics\.rating/, 'update attempts set answer = null': /./, "update marks set name = 'x'": /marks\.name/, "update settings set value = '{}' where key = 'forest'": /settings\.forest/,
    "delete from settings where key = 'app'": /settings\.app/, 'delete from marks': /rows of marks/, 'delete from todos': /rows of todos/, 'drop table marks': /marks/, 'alter table goals drop column author': /goals\.author/, "alter table goals rename column author to writer": /goals\.author/, 'update sessions set focus_s = focus_s + 1': /sessions\.focus_s/ }
  for (const [sql, why] of Object.entries(wrong)) withFile(version, ({ file, keep }) => {
    if (sql.includes('topics set notes')) { const db = new DatabaseSync(file); db.exec("update topics set notes = 'mine' where id = 1"); db.close() }
    const old = all(file); assert.throws(() => openDb(file, { keep, steps: [...MIGRATIONS, sql] }), e => why.test(e.message) && e.message.includes('as it was before'), sql); assert.deepEqual(all(file), old, sql)
  })
})

test('a step may change what it names, and nothing beside it', () => withFile(released[0], ({ file, keep }) => {
  const open = step => openDb(file, { keep, steps: [...MIGRATIONS, step] }), sql = "update marks set name = 'x', icon = 'y'"; assert.throws(() => open({ sql, changes: ['marks.name'] }), /not as it was: marks\.icon/)
  assert.throws(() => open({ sql: "update settings set value = '{}' where key in ('app', 'forest')", changes: ['settings.forest'] }), /not as it was: settings\.app/)
  assert.throws(() => open({ sql: 'delete from sessions', changes: ['sessions', 'session_topics', 'watched', 'attempts'] }), /leads nowhere|fewer/, 'the record itself never gets less')
  const db = open({ sql, changes: ['marks.name', 'marks.icon'] }); assert.equal(db.prepare('select name from marks').get().name, 'x'); assert.equal(db.prepare('select count(*) n from temp.sqlite_master').get().n, 0, 'nothing is left lying about'); db.close()
}))

test('without a copy nothing is changed', () => withFile(released[0], ({ dir, file }) => {
  const old = all(file), taken = join(dir, 'backups'); writeFileSync(taken, 'a file where the folder should be')
  assert.throws(() => openDb(file, { keep: taken, steps: [...MIGRATIONS, 'create table later(id integer) strict'] }), /couldn’t keep a copy .* changed nothing/); assert.deepEqual(all(file), old)
}))

test('a file of a newer Cosmo is left alone', () => withFile(released[0], ({ file, keep }) => {
  openDb(file, { steps: [...MIGRATIONS, 'create table later(id integer) strict'] }).close(); const newer = all(file)
  assert.throws(() => openDb(file, { keep }), /newer version of Cosmo/); assert.deepEqual([all(file), before(keep)], [newer, []])
}))

test('the last copies before an update are kept, and nothing else is touched', () => withFile(released[0], ({ file, keep }) => {
  for (let n = 1; n <= 7; n++) openDb(file, { keep, steps: [...MIGRATIONS, ...Array(n).fill('select 1')] }).close()
  writeFileSync(join(keep, 'mine.db'), 'x'); openDb(file, { keep, steps: [...MIGRATIONS, ...Array(8).fill('select 1')] }).close()
  assert.deepEqual([before(keep).length, existsSync(join(keep, 'mine.db'))], [5, true])
}))
